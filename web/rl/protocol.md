# RL worker protocol

`rl/worker.ts` (Node) holds K games; `rl/env.py` drives one worker per process: `VecEnv` (version 1: Python
chooses each action, STEP frames) or `ActorPool` (version 2: the worker holds the policy and plays alone, see
"Actor mode" below).
Encoding: `rl/encode.ts`. Shared spec: `rl/SPEC.md`.

## Transport

- `env.py` makes a Unix socket pair per worker, with 4 MB send and receive buffers, and passes one end to the worker.
  The worker gets its descriptor number in the environment variable `RL_FD` and uses blocking
  `readSync` / `writeSync` on it. Without `RL_FD` the worker uses stdin and stdout.
- Why a socket, not pipes: macOS pipes hold 16 to 64 KB. A reply is up to about 1 MB, so with pipes each worker waited
  until Python drained the workers before it, and the workers ran in turn. Why `RL_FD`, not stdio: Node makes stdio
  sockets non-blocking.
- The worker sends console output to stderr. `VecEnv(log=...)` selects where it goes.
- All numbers are little endian. Each frame is `u32 length` followed by `length` bytes of payload.

## Commands (Python to worker)

| Byte 0 | Command | Payload after byte 0 | Reply |
| --- | --- | --- | --- |
| 1 | INIT | UTF-8 JSON `WorkerConfig` | JSON `{stateDim, actionDim, actionTypes, meta, envs, heroes}` |
| 2 | RESET | nothing | batch |
| 3 | STEP | bytes 1 to 3: padding; then `int32[K]` choices | batch |
| 5 | STATS | nothing | JSON counters |
| 4 | CLOSE | nothing | none; the worker exits |

`WorkerConfig`: `envs` (K), `seed`, `envOffset` (global index of the first env), `numEnvs` (all envs),
`agentSeats` (`"all"` or seat indexes), `botDifficulty` (0 to 4, preset of `src/bot-config.ts`), `maxActions`,
`maxDecisions` (default 4000), `maxSteps` (default 40000).

A choice is an index into the legal list of the env's pending decision. If an index is out of range, the worker uses 0
and counts `badChoice`.

## Batch reply

The payload has these parts in this order. M = `meta` from INIT (10).

| Part | Type | Size |
| --- | --- | --- |
| meta | int32 | K × M |
| fame | float32 | K × 4 |
| final fame | float32 | K × 4 |
| state | float32 | K × STATE_DIM |
| actions | float32 | (sum of nLegal) × ACTION_DIM, the rows of env 0, then env 1, ... |

Meta of each env: `seat` (absolute index that decides), `nLegal` (rows sent, at most maxActions), `done`,
`endReason` (0 none, 1 complete, 2 stalled, 3 truncated), `nLegalRaw` (before the cap), `agentBits` (bit s: seat s is
an agent; of the ended game if done), `gameIndex`, `decisions` (in this game), `workerStepUs` (time of the worker's
last STEP, without encoding), `endedHeroes` (if done: each seat's hero in the ended game, 4 bits per seat, seat 0 lowest,
value = index into INIT `heroes` + 1, 0 unknown).

Fame is by absolute seat. It is the true fame (`playerFame`, with Helen), so do not use it as an input to the policy.
The state is relative to the deciding seat and holds only what that seat may see.

## Game loop in the worker (one env)

1. `settle()` (storm sweeps, burns, auto cargo).
2. If a built-in bot seat is deciding, it makes its move (`botActions`, first accepted).
3. Otherwise each deciding agent seat gets `legalActions`. A seat with exactly one legal action plays it (`forced`).
   The first seat with two or more legal actions is the pending decision.
4. If no seat can act this way, `sim.botMove()` runs. If that also fails, the game is **stalled**.
5. A game that passes `maxSteps` simulator steps or `maxDecisions` agent decisions is **truncated**.
6. A game that ends for any reason reports its fame as it is, sets `done`, and a new game starts at once
   (auto-reset). The state in the same reply is from the new game.

Game seeds: `((seed × 1000003 + globalEnv + game × numEnvs) >>> 0) + 1`. The same settings and choices replay the same games.
Agent seats use the bot preset with Helen memory level 2. The encoder reads Helen identities that the seat saw from
that memory.

## Python side

- `step` sends all STEP frames first, then reads each reply into a buffer that was allocated before. Then it copies
  the data into two `Batch` buffer sets, which it uses in turn. A `Batch` stays valid until two more calls; copy what you keep.
- Padding rows of `actions` are zero and `mask` is False.

# Actor mode (version 2)

`ActorPool` sends INIT with `mode: "actor"`. The worker then holds policy slots and plays its games with
`policy.ts`; Python only loads weights and asks for rollouts. VecEnv commands (RESET, STEP) are not used in this mode.

## INIT config (actor)

`mode: "actor"`, `envs` (K), `seed`, `envOffset`, `numEnvs`, `botShare`, `botAgentSeats`, `botDifficulty`,
`poolProb`, `maxActions`, `maxDecisions`, `maxSteps`, `workAhead`. Reply: JSON `{stateDim, actionDim, actionTypes,
envs, heroes, actor: true}`.

## Commands

| Byte 0 | Command | Payload after byte 0 | Reply |
| --- | --- | --- | --- |
| 6 | SET_POLICY | bytes 1-3 padding; u32 slot; u32 version; policy binary | none |
| 7 | DROP_POLICY | bytes 1-3 padding; u32 slot | none |
| 8 | ROLLOUT | bytes 1-3 padding; u32 quota; u32 W; float32 weights[W] (weight of slot k at index k; W = 0: equal) | rollout |
| 5 | STATS | nothing | JSON counters of the actor (since start) |

Policy binary (`policy.ts` `policyFromBinary`, `env.py` `pack_policy`): u32 header length; UTF-8 JSON header
`{config: {state_dim, action_dim, hidden, emb, layers}, tensors: [{name, shape}], update?, env?}`; zero padding to a
multiple of 4 bytes; the float32 data of the tensors in header order (the PyTorch state_dict, row-major).
Commands are handled in order: a SET_POLICY sent during a rollout applies after it. A bad frame stops the worker
(its stack trace goes to the log); Python then reports "rl worker exited".

## Rollout reply

All parts are 4-byte little-endian numbers. D = recorded decisions, M = sum of n_legal, G = ended games.

| Part | Type | Size |
| --- | --- | --- |
| header | int32 | 8: D, M, G, STATE_DIM, ACTION_DIM, info bytes, 0, 0 |
| env, game, seat, n_legal, action, version | int32 | D each |
| logp, value | float32 | D each |
| fame | float32 | D × 4 |
| state | float32 | D × STATE_DIM |
| actions | float32 | M × ACTION_DIM |
| end_env, end_game, end_reason, end_decisions, stall_seat, kind | int32 | G each |
| owners, heroes | int32 | G × 4 each |
| final_fame | float32 | G × 4 |
| info | UTF-8 JSON | info bytes, then zero padding to 4 |

`info`: counters of the worker since its last reply: busyMs (time playing), waitMs (the rest: idle, reading, writing),
forwardMs, encodeMs, decisions (all slots), recorded, poolDecisions, forced, botMoves, rejected, rejectedPool, capped,
games, complete, stalled, truncated, errors, ahead (recorded before the command came), rollouts; decisionsTotal.
For completed games, `exitSeats` counts seats held by the current policy, `exitChoices` counts those that chose
an exit at least once and `exits` counts those that left the map.

## Game loop (one env)

- Env kind by local index: env j plays bot games when floor((j+1)·botShare) > floor(j·botShare), the same in every worker.
- Each game: seed as in version 1; a per-game generator (from the seed) shuffles the seats. Bot game: the first
  botAgentSeats seats of the shuffle are the current policy (owner -1), the rest built-in bots (-2, preset
  botDifficulty). Self-play: all seats -1; when a pool slot is loaded, with chance poolProb the first 1 to 3 seats of the
  shuffle go to one pool slot k (drawn by the rollout weights; kind 1). Policy seats use Helen memory level 2.
- Loop: settle; bot seats move first; a policy seat with one legal action plays it (forced, no record); with two or
  more, its slot's policy encodes the state and the first maxActions legal rows, samples at temperature 1 (seeded
  generator per worker) and plays. Slot-0 seats are recorded (state and rows go straight into the reply buffers, with
  logp, value, fame of all seats before the move); pool seats skip the value head and are not recorded. A seat of a
  dropped pool slot plays with slot 0, not recorded. A rejected chosen action: another legal action is played, the
  decision is not recorded (rejected).
- If nobody can act, `sim.botMove()`; if that fails, the game is stalled. Past maxDecisions agent decisions (all slots)
  or maxSteps simulator steps: truncated, and stall_seat = the seat with the most of the game's last 200 decisions.
  An engine exception: stalled (errors). Each end writes an end record and starts the next game of the env.
- Rollout: round robin over the envs (one recorded decision per env per turn), until quota decisions are recorded.
  The cursor and the games continue in the next rollout.
- Work ahead (`workAhead`, the default of ActorPool): the socket is non-blocking (Python sets O_NONBLOCK on the
  worker's end). Between commands the worker polls for a frame and, while none waits, plays on into the next
  rollout's buffer, up to the last quota. The next ROLLOUT counts those decisions (info.ahead).

## Python side (ActorPool)

`set_policy` packs the weights once and sends the same frame to every worker. `rollout_async` sends ROLLOUT with
quota = ceil(decisions / workers) and starts one reader thread per worker (so the workers never wait for Python to
read). `rollout_wait` joins them and concatenates the columns (numpy, no loop per decision).
