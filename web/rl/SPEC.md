# RL interface (shared spec for the training work)

Directory: web/rl/. Python venv: web/rl/.venv (torch 2.15, numpy; Python 3.13; MPS available; 18 CPU cores).
Run Python as web/rl/.venv/bin/python. Add packages with: VIRTUAL_ENV=web/rl/.venv uv pip install X (then record them in web/rl/requirements.txt).

## Ownership (do not edit files another agent owns)
- Agent SPEED: web/src/legal-actions.ts, web/sim.ts, web/scripts/agent-bench.js, web/scripts/sim-bench.js, web/tests/sim.test.js, room-engine internals if needed for speed.
- Agent ENV: web/rl/encode.ts, web/rl/worker.ts, web/rl/env.py, web/rl/protocol.md, web/tests/rl-encode.test.js.
- Agent TRAIN: web/rl/model.py, web/rl/train.py, web/rl/export.py, web/rl/policy.ts, web/rl/eval.ts, web/rl/README.md, web/rl/requirements.txt, web/rl/fake_env.py, web/rl/checkpoints/ (git-ignored).

## Game facts
- web/sim.ts SimGame: new SimGame({seed, hostBot, bots:[..3], autoCargo:true}); sim.choices({skipForced:true}) -> [{seat, legal: RoomAction[]}]; sim.act(seat, action); sim.complete; sim.room.
- 4 seats. Seat 0 is the host seat (config hostBot), seats 1-3 are config.bots. Every seat is a bot in the room; an agent controls a seat by acting for it through choices()/act() before any bot moves (bots only move when sim.botMove()/step() is called; choices() calls botMove only when no seat has a legal action).
  To mix agent seats with built-in bot seats, the worker calls sim.botMove()-style logic only for non-agent seats (ENV agent decides how; for example loop: settle; if a non-agent seat is deciding, let the bot move it; else ask the agent).
- Fame: playerFame(room, color) from web/src/fame.ts. Reward target: final fame of the seat (optimize fame).
- Agents must be able to take every action: trial combat (trial-*), diplomacy (roll-diplomacy, pay-alliance-card...), sack (choose-palace-action sack, roll-sack...), hospitality, theme cards, voyage, Helen.

## Encoder (web/rl/encode.ts) – exports
- STATE_DIM: number, ACTION_DIM: number, ACTION_TYPES: string[] (fixed vocabulary, all RoomAction types the agent can see).
- encodeState(room, seatIndex): Float32Array(STATE_DIM). Only what that seat may see (own hands; other seats' hand sizes; no hidden Helen identities the seat has not seen). Normalize values to about [-1, 1] / [0, 1].
- encodeAction(room, seatIndex, action): Float32Array(ACTION_DIM): action type one-hot + parameter features (palace one-hot, target seat relative to actor, gift/card features, node position, die/value numbers, payment size...).
- Must be fast: target < 30 µs per state, < 3 µs per action. No JSON.stringify of the room.

## Worker protocol (web/rl/worker.ts <-> web/rl/env.py)
Binary, length-prefixed frames on stdin/stdout (little endian). Worker holds K games. Details in web/rl/protocol.md (ENV writes it).

## Python API (web/rl/env.py) – TRAIN codes against this
class VecEnv:
    def __init__(self, n_workers: int = 16, envs_per_worker: int = 8, seed: int = 0,
                 agent_seats: str | list[int] = 'all',   # 'all' = self-play; or list of seat indices; others are built-in bots
                 bot_difficulty: int = 4, max_actions: int = 256)
    state_dim: int; action_dim: int; num_envs: int
    def reset(self) -> Batch
    def step(self, choices: np.ndarray) -> Batch   # choices[i] = index into the legal list of env i's pending decision
    def close(self)
Batch (numpy, N = num_envs, every env always has exactly one pending agent decision; an env whose game ended auto-resets and reports done):
    state:   float32[N, state_dim]
    actions: float32[N, max_actions, action_dim]   (zero padded)
    mask:    bool[N, max_actions]
    seat:    int64[N]          seat index that decides now
    fame:    float32[N, 4]     current fame of all 4 seats (for shaping)
    done:    bool[N]           True if the env's PREVIOUS game ended at this step (the state shown is already a new game)
    final_fame: float32[N, 4]  final fame of the ended game (valid where done)
    agent_mask: bool[N, 4]     which seats are agent controlled in the ended/current game
If a decision has more legal actions than max_actions, the worker keeps the first max_actions (log it).


# Version 2: actor workers (2026-12-10)

The sections above describe version 1 (VecEnv: Python chooses every action). Version 2 adds actor workers: each worker holds
the policy weights, plays its games alone and returns trajectories. Version 1 (VecEnv, STEP frames) stays as it is.
Background and numbers: the coordinator's FINDINGS.md (path in your prompt).

## Ownership (version 2 work)
- Agent ACTIONS: web/src/legal-actions.ts, web/sim.ts, web/tests/sim.test.js, web/scripts/sim-fuzz.js, web/scripts/agent-bench.js.
  Rules files (room-engine.ts, turn-game.ts, ...) only for a clear rules bug, with a note in the report.
- Agent ACTOR: web/rl/worker.ts, web/rl/env.py, web/rl/protocol.md, web/rl/policy.ts, web/rl/encode.ts (no layout change),
  web/tests/rl-encode.test.js, new web/tests/rl-actor.test.js.
- Agent TRAIN: web/rl/train.py, web/rl/model.py, web/rl/export.py, web/rl/fake_env.py, web/rl/bench_model.py, web/rl/README.md,
  web/rl/requirements.txt, web/training-log.ts, web/src/TrainingLab.svelte.
- Agent EVAL: web/rl/eval.ts, new web/rl/league.ts, new web/rl/EVAL.md, new web/tests/rl-eval.test.js.
- Coordinator: web/rl/SPEC.md.

## Fixed interfaces
- sim.ts (ACTIONS keeps these): SimGame {settle(), complete, deciding(), agentActions(seat), act(seat, action), botMove(), steps, recent, room};
  agentLegalActions(room, seat). After fix 1 an agent's legal lists make every game finite (no undo, no repeat without limit).
- policy.ts (ACTOR keeps these): policyFromJson(json).choose(room, seat, legal, {sample, temperature, random, maxActions}), scoreActions, forward, selfTest,
  JSON format 'stormy-policy-1' of export.py. The model family stays: state MLP (layers x hidden, ReLU), action MLP (2 layers, emb), query, join, score,
  value MLP; sizes come from config {state_dim, action_dim, hidden, emb, layers}. TRAIN changes sizes only. A new layer type needs a note to ACTOR first.
- eval.ts CLI (EVAL keeps these flags): --policy FILE|bot|random --games N --seats S --rotate --sample --temperature T --difficulty D --seed S --jobs J --json.
  --json prints one JSON object with at least: games, winRate, winLo, winHi (Wilson 95%), completeWinRate, complete, truncated, stalled, agentFame, botFame,
  decisionsPerGame, byHero {NAME: {games, winRate, fame}}. In winRate a truncated or stalled game is a loss for the agent. train.py calls this.

## Python API of the actor workers (web/rl/env.py, ACTOR writes it, TRAIN codes against it)

class ActorPool:
    def __init__(self, n_workers: int = 14, envs_per_worker: int = 16, seed: int = 0,
                 bot_share: float = 0.25,       # share of the envs that play bot games (spread over all workers, so the workers are alike)
                 bot_agent_seats: int = 1,      # current-policy seats in a bot game; which seats: random per game
                 bot_difficulty: int = 4, pool_prob: float = 0.3,   # self-play game: with this chance 1 to 3 random seats go to one pool slot
                 max_actions: int = 256, max_decisions: int = 2000, max_steps: int = 40000, log=None)
    state_dim: int; action_dim: int; action_types: list[str]; hero_names: list[str]; num_envs: int
    def set_policy(self, slot: int, config: dict, tensors: dict[str, np.ndarray], version: int = 0) -> None
        # slot 0: the current policy (its decisions are recorded). Slots 1..: pool opponents (not recorded). tensors: state_dict as float32 arrays.
    def drop_policy(self, slot: int) -> None
    def rollout_async(self, decisions: int, slot_weights: dict[int, float] | None = None) -> None
        # every worker plays on (games continue across rollouts) until it has its share of 'decisions' recorded decisions, then replies.
        # slot_weights: chance of each pool slot when a game gets a pool opponent (default: equal).
    def rollout_wait(self) -> Rollout
    def stats(self) -> dict
    def close(self) -> None

Rollout (numpy; D recorded decisions = decisions of slot-0 seats; M = sum of n_legal; G = games that ended in this rollout):
    env:      int32[D]     global env index
    game:     int32[D]     game number in that env (from 0)
    seat:     int8[D]      absolute seat that decided
    state:    float32[D, state_dim]
    n_legal:  int32[D]
    actions:  float32[M, action_dim]   rows of decision 0, then decision 1, ...
    action:   int32[D]     index of the action that was played, in the decision's rows
    logp:     float32[D]   log probability of that action under the policy that chose it (temperature 1)
    value:    float32[D]   value output of that policy
    fame:     float32[D, 4]  true fame (with Helen) of the 4 absolute seats at the decision. Reward only, never an input.
    version:  int32[D]     version of the slot-0 policy that decided
    end_env, end_game: int32[G]; end_reason: int8[G] (1 complete, 2 stalled, 3 truncated); final_fame: float32[G, 4];
    owners:   int8[G, 4]   per seat: -1 current policy, -2 built-in bot, k >= 1 pool slot k
    heroes:   int8[G, 4]   index into hero_names, -1 unknown
    end_decisions: int32[G]  agent decisions in the game (all slots)
    stall_seat: int8[G]    truncated game: the seat with the most of the game's last 200 decisions; else -1
    kind:     int8[G]      0 self-play, 1 self-play with pool opponents, 2 bot game
    info:     dict         worker_busy (share of wall time the workers computed), policy_share (share of worker time in the forward pass), rejected, capped, ...
Order: the decisions of one env are in play order. The end of game g of env e comes in the rollout of its last decision or a later one.
One trajectory = the decisions with the same (env, game, seat); its end is the end record (env, game). A trajectory can cross rollouts.
A decision whose chosen action the engine rejects is not recorded (count it in info.rejected).
Forced moves (one legal action) are played without a record, as in version 1.

Trainer loop (fixes 5 and 6): r = rollout_wait(); set_policy(0, newest weights); rollout_async(n); update on r. So the workers play
rollout n+1 with the weights of update n-1 while the trainer does update n.

## Scoring a truncated game (fix 2, TRAIN)
The worker reports end_reason 3 and stall_seat. The trainer scores the stall seat as last place (as a loss in every win statistic).
Statistics also give the share of truncated games and the win rate on complete games only.

## Notes between agents
Write to NOTES-<FROM>-to-<TO>.md in the coordinator's scratchpad (path in your prompt) and read the notes addressed to you now and then.
