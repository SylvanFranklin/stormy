# Stormy Seas RL bots

[Captain](CAPTAIN.md) is the bundled browser opponent. Its trainer uses the TypeScript game engine,
mirrored perturbations of a small set of weights and complete self-play games.

## PPO networks

PPO that trains bots to win Stormy Seas. The rules and the policy run in Node actor workers (`worker.ts`, `policy.ts`,
driven by `env.py` ActorPool); the network trains in PyTorch (`train.py`); a trained policy plays again in plain
TypeScript (`policy.ts`), with no Python. The interfaces between the parts are in `SPEC.md` ("Version 2").

| File | What it does |
| --- | --- |
| `env.py`, `worker.ts`, `encode.ts`, `policy.ts` | ActorPool: each worker holds the policy weights, plays its games alone and sends back whole trajectories (numpy arrays) |
| `fake_env.py` | FakeActorPool (and the old VecEnv): same API with random, learnable data and a "freeze" trap (no JS): tests the trainer |
| `model.py` | Policy: state MLP, action MLP per legal action, logit per (state, action), value head |
| `train.py` | PPO loop on the actor workers: rewards, GAE per trajectory, opponent pool, evaluation in the loop, logs, checkpoints |
| `export.py` | Checkpoint `.pt` to `.json` for `policy.ts` |
| `eval.ts`, `league.ts`, `EVAL.md` | Fixed-seed evaluation against built-in bots with intervals; head-to-head |
| `behavior.ts` | Behavior profile: action types, choices, repeats and entropy per game, fame sources, agent next to the built-in bot (`--mode bots\|self\|mixed`) |
| `bench_model.py` | PPO update time and memory on cpu and mps (synthetic batches with the real sizes) |

## Setup

All commands run from `web/`.

```sh
uv venv --python 3.13 rl/.venv            # once (the venv may exist already)
VIRTUAL_ENV=rl/.venv uv pip install -r rl/requirements.txt
```

## Commands

```sh
# trainer only, no JS (1-2 minutes; the bot win rate goes from 0 to ~1)
rl/.venv/bin/python rl/train.py --env fake --name fake --workers 4 --rollout 16384 --minibatch 4096 --hidden 128 --layers 2 --updates 80 --eval-every 0
# smoke run on the real game (10-15 minutes)
rl/.venv/bin/python rl/train.py --name smoke --minutes 12 --workers 6 --eval-every 5 --eval-games 100
# long run (all defaults: 14 workers, 1024x3/256 network, 49k decisions per update, eval every 20 updates)
rl/.venv/bin/python rl/train.py --name long
# continue a run (same --name: one log; the network sizes, optimizer, pool and best score come from the checkpoint)
rl/.venv/bin/python rl/train.py --name long --resume rl/checkpoints/long.pt
# play the weights in JS
node rl/eval.ts --policy rl/checkpoints/long-best.json --games 400 --rotate --sample --seed 1000 --jobs 8
```

The Training tab (dev server, Bot lab → Training) starts, stops and continues runs with these defaults (name, minutes,
workers and the share of games against bots are in the form). Stop a run with the tab's Stop button, Ctrl-C or SIGTERM:
it finishes the update, saves and exports the JSON weights. `--minutes` and `--updates` also end a run.

Files: `rl/checkpoints/NAME.pt` (latest, every `--save-every` updates and at the end), `NAME-uN.pt` (every
`--keep-every`), `NAME-best.pt` and `NAME-best.json` (best evaluation lower bound so far), `NAME.json` (export at the end),
`NAME-eval.json` (weights of the evaluation that runs now). Logs: `rl/runs/NAME.jsonl` (one row per update), `NAME.out`
(stdout when started from the tab), `NAME.eval-out`, `NAME.eval-err`. Both folders are git-ignored.

## How it works

**Loop.** `r = rollout_wait(); set_policy(0, newest weights); rollout_async(n); update on r`. The workers play rollout
n+1 with the weights of update n-1 while the trainer computes update n, so neither side waits for the other unless one is
slower. PPO's ratio uses the log probability the worker recorded, so this lag of one version is corrected.

**Trajectories.** A trajectory is the decisions of one (env, game, seat). A rollout is numpy arrays (no Python object per
decision). The trainer sorts the decisions by trajectory, finds each decision's next decision of the same seat, and
carries the open tail (the last decision of a game that has not ended, whose reward is still unknown) into the next
rollout. GAE runs over a [trajectories × length] matrix, so it is vectorized over trajectories. At a rollout boundary
the advantage bootstraps from the value of the next decision.

**Reward (`--reward rank`, the default).** At the end of a game: +1 first, -1 last, linear between, ties shared, on the
true final fame of the 4 seats. Plus shaping: `coef × (Δ relative fame)`, relative fame = own fame minus the mean of
the others, written as `coef × (γ·φ' − φ)` so that it telescopes. `coef` anneals linearly from `--shaping-start`
(0.01: a margin of 100 fame is worth one rank step) to `--shaping-end` (0.002) over `--shaping-updates` (1500): early on
it gives a dense signal, later the target is almost only the place. `--reward relative` and `--reward fame` are the
old rewards (no terminal term).

**Capped games.** A game that hits the decision cap (truncated) or stalls pays no seat: the stall seat (the seat with
most of the last 200 decisions) scores -1 - `--stall-penalty` (0.5, below last place, so a freeze never beats losing),
every other seat scores at most 0, and every seat gives back its positive shaping (the give-back cancels the
discounted shaping sum exactly). In every win statistic a capped game is a loss for the stall seat, and in games against
bots a loss for the agent.

**Discount.** `--gamma 1.0`, `--lam 0.95`. Games are finite (30-150 decisions per seat, capped) and only the end
counts, so there is no reason to discount: with γ < 1 a seat that will lose prefers to delay the loss (γ^T × -1 > -1),
which is the freeze again; γ = 1 removes that incentive by construction. λ = 0.95 keeps the variance
of a 150-step terminal reward low; the value head carries the rest.

**Normalization.** Advantages are normalized over the whole batch (once per update, not per minibatch). Rewards are not
normalized in rank mode (`--reward-norm auto`: off for rank, whose rewards are bounded; on for fame and relative,
divided by the running std of the return). No value clipping (it does not help in published PPO ablations and slows
the value head when the returns change scale with the annealed shaping).

**Schedules.** Learning rate: 5 updates of warmup, then linear from `--lr` 3e-4 to `--lr-end` 1e-4 over
`--lr-updates` 3000, then constant. Entropy bonus: linear from `--ent` 0.01 to `--ent-end` 0.003 over `--ent-updates`
2000. Each schedule runs on the update count, so a resumed run continues it.

**Batch and network.** 49,152 decisions per update (`--rollout`), 3 epochs of fixed minibatches of 8,192, stop after an
epoch whose mean KL passes `--target-kl` 0.03. Network 1024×3 state MLP, action embedding 256 (5.4 M parameters); the
WebAssembly forward pass in the workers takes ~0.32 ms per decision, about 17% of a worker's time.

**Fixed shapes.** MPS compiles a graph per tensor shape. Every minibatch has exactly `--minibatch` decisions plus one
dummy state, the action rows are padded to one of 8 sizes per octave, and the logits are always [B+1, `--max-actions`].
So the update keeps a handful of shapes for the whole run. Measured (synthetic batches with the real sizes, 49k
decisions, 3 epochs, machine shared): MPS 0.7 s (256×2/128), 1.2 s (512×3/256), 1.7 s (1024×3/256); CPU 4 threads
2.1 s, 4.1 s, 6.4 s. So `--device auto` uses MPS. Over 320 updates with changing batch sizes the MPS update time stayed
at 1.0-1.3 s and the MPS memory at 2.1 GB (`bench_model.py --vary`). The full training loop over 320 updates (fake
actors with the real dimensions, 1024×3/256, 16k decisions per update): update 0.61-0.74 s (median per 40 updates),
RSS 2.6-3.5 GB with no trend, MPS memory 1.1 GB flat. A numpy helper thread prepares the next minibatch while the
device computes the current one (1024×3/256, 49k decisions: 1.6 s on MPS, 4.4 s on 4 CPU threads).

**Opponent pool.** Every `--pool-every` (10) updates the current weights become a snapshot. At most `--pool-size` (12)
spaced snapshots stay: when there are too many, the one whose neighbors are closest on a log-age scale goes, so the
ages spread over the whole run (old, middle, recent). The `--pool-best` (3) snapshots with the best evaluation lower
bound stay too. `--pool-prob` (0.3) of the self-play games give 1 to 3 seats to one snapshot; the trainer chooses the
snapshot by its weight `(1 - p)^2 + 0.02`, where p is the current policy's score against it (mean place, 0.5 even,
decayed counts): snapshots the policy beats clearly are rarely chosen. The pool is saved in the checkpoint.

**Evaluation in the loop.** Every `--eval-every` (20) updates the trainer exports the weights and starts
`node rl/eval.ts --policy NAME-eval.json --games 200 --rotate --sample --seed 9001 --jobs 2 --json` in the background;
training goes on. The same seed every time: the same deals, so changes are not seed noise. When it ends, the row of
that update gets the `eval_*` fields, and `NAME-best.pt/.json` is replaced when the lower bound of the win rate is the
best so far.

## Opponents, memory and planning (version 3)

- **Bot games:** `--bot-share` 0.25 (the Training tab form too). Each built-in bot seat draws its difficulty from
  `--bot-difficulties` (default `2,3,4`), so the policy meets weak and strong bots. The eval still uses `--eval-difficulty`.
- **Memory in the state** (`encode.ts`, `STATE_DIM` 1715): Helen identities are what the seat believes at Helen
  memory level 2 (its own looks, followed through public moves, plus the deduction that only one Helen is real);
  which heroes looked at each Helen token (a look is public, its result is not; `bot-helen.ts` `looks`); the palace
  of each hero's last arrival (a hero cannot sail back to it); and the current season's Voyage cards already played
  (count, storms, mean winds), so the policy can tell what is left in the deck.
- **Hidden information:** the state holds only what the seat can see. The own Helen aboard is real or not by the
  Helen fame the server sends to that player. The search resamples hidden facts (`determinize`).
- **Planning:** a network bot in the room server plans `BOT_SEARCH.live` (300 ms) per decision unless its config sets
  `search`; headless games (`sim.ts`, eval) keep 0 so a seed replays the same game.

## What the numbers mean

One stdout line and one JSONL row per update. The main ones:

- `eval_win` [`eval_win_lo`, `eval_win_hi`]: **the number to watch.** Win rate of one trained seat (rotating) against
  three built-in bots of difficulty `--bot-difficulty`, capped games as losses, with the 95% Wilson interval. Even is 25%;
  the built-in bot itself wins about 25-29% in its own seat. `eval_update` names the weights; `eval_complete_win`,
  `eval_truncated`, `eval_agent_fame`, `eval_bot_fame`, per hero in `heroes.NAME.eval_*`.
- `bot_win`: the same in the training games (moving mean over `--log-games`, sampled policy, random seat), capped
  games as losses; `bot_win_complete` only complete games. A gap between the two means the agent caps games.
- `exit_choice_rate` and `exit_rate` give the shares of current-policy ships that chose a route to an exit and
  actually left the map during this update. The counts are `exit_choices` and `exits`. Each rate uses
  `exit_seats`, the number of seats the current policy played in completed games. A dash in the Training tab
  means the older log lacks the field or no qualifying games finished during that update.
- `truncated_share`, `stalled_share`: share of the last games that hit the cap or stalled. `game_decisions`: agent
  decisions per finished game.
- `pool_win`: mean score (place, 0.5 even) of the current policy against snapshots; `pool` lists each snapshot with its
  score p, games and weight.
- `dps` decisions per second over the run; `worker_busy` share of time the workers play; `policy_share` share of the
  worker time in the forward pass; `wait_s` time the trainer waited for the rollout (large when the workers are the
  bottleneck, near 0 when the update is), `update_s` the PPO update, `rss_mb` and
  `mps_mb` trainer memory (both must stay flat).
- `pi_loss`, `v_loss`, `entropy`, `kl` (mean over minibatches), `kl_first` (KL of the first minibatch: the lag of the
  rollout policy), `clipfrac`, `explained_var` (value head quality, 1 is perfect), `shaping`, `lr`, `ent_coef`.

## Measured (2026-12-10, machine shared with other jobs, load 13-22 on 18 cores)

Smoke run `smoke-v2`: 6 workers, fresh 1024×3/256 network, all other options default, 13 minutes, eval every 4 updates
with 100 games (`--eval-every 4 --eval-games 100`):

| | start | end (update 23) |
| --- | --- | --- |
| decisions/s | 1,120 | 1,430 (worker_busy 0.99, policy_share 0.18-0.20) |
| PPO update (49k decisions, MPS) | 4-5 s (another MPS job ran) | 2.4-2.9 s (before the minibatch prefetch; bench with it: 1.6 s) |
| trainer RSS / MPS memory | 1.5 GB / 2.1 GB | 0.3-4.2 GB, no trend / 2.1 GB flat |
| truncated share, decisions per game | 0, 259 | 0.25%, 286 |
| eval win (95%) vs difficulty-4 bots | 14.0% [8.5, 22.1] (u4) | 17.5% [11.3, 26.1] (u20) |
| training win vs bots, fame vs bots | 10%, 36 vs 75 | 15%, 51 vs 72 |
| entropy, explained variance | 1.69, -0.02 | 1.61, 0.60 |

The built-in bot wins about 25% in the same evaluation, so 13 minutes is far from strong; the point of the smoke run is
that every number moves the right way and nothing leaks.

## The alarm

A line `ALARM uN: ...` on stdout and an `alarm` field in the row when, over the last `--log-games` games,
- more than 2% of the games are truncated, or
- decisions per game are more than twice the value at the start of the run (the first window of games).

Either means the policy found a way to drag games out (the freeze of the "overnight" run: a leading seat repeated actions
until the cap). The trainer already scores such games as losses, so the policy should unlearn it; if the alarm stays,
look at the worker log lines of capped games (phase and recent actions), report the loop to the rules/legal-actions side,
and check `eval_truncated`. The Training tab shows the alarm as a red line above the charts.

## Trained networks as bots

Any exported weights file (`rl/checkpoints/NAME.json`, or `rl/bots/NAME.json` for bots you keep) can play a seat:
in the lobby's bot settings or the Bot lab, set **Player** to "Trained network: NAME". The list shows only weights that
fit the current encoder. The Training tab's **Export weights now** exports the latest checkpoint of a run that goes on.

## Planning at play time

`search.ts` adds a short lookahead to a trained network when it plays (lobby bots, `eval.ts`, `league.ts`). It is
**off by default**: in every test so far it did not beat the same network without search (table below).

How it works: at a decision the network scores the legal actions; a Gumbel draw picks up to 4 candidates (with no
search, the argmax of Gumbel + logits is the network's own sample). Each simulation copies the room and redraws what the
seat cannot see (draw piles, other heroes' Theme and Voyage hands and face-down Voyage card, unseen Helen identities, the
deck shuffle seed, the dice), plays the candidate, lets every seat play the network until the seat's next decision, and
scores it with the value output (own minus the mean of all seats) plus the shaping term. All candidates of a round share
one world. Sequential halving spends the time; the move is argmax of Gumbel + logits + sigma(q). The loop guard runs in
the copies on a copy of the seat's memory. `tests/rl-search.test.js` checks that two rooms that differ only in hidden
facts give the same worlds and the same search result.

Options: `BotConfig.search` (ms per move; default `BOT_SEARCH.default` = 0 in `src/bot-config.ts`);
`eval.ts --search MS` (policy side), `--vs-search MS`, `--compare-nosearch` (same games without search, paired),
`--search-scale`, `--search-k`, `--search-horizon`, `--search-fixed-scale`, `--search-sims N`;
`league.ts FILE@MS` or `--search MS`. Cost at 300 ms: mean 190-220 ms per move, p95 ~310 ms; the room server blocks for
that time, on top of the bot delay.

Measured (1 search seat vs 3 seats of the same network without search, 200 games, seats rotated, paired with the same games
without search; win points, 95% CI):

| weights | ms | scale | search | no search | difference |
| --- | --- | --- | --- | --- | --- |
| smoke289 | 300 | 1 | 23.5 | 23.5 | +0.0 (-8.7..8.7) |
| night1 u279 | 300 | 1 | 21.5 | 28.5 | -7.0 (-15.6..1.6) |
| night1 u960 | 100 | 1 | 22.0 | 27.3 | -5.2 (-12.5..2.0) |
| night1 u960 | 100 | fixed 0.2 | 23.7 | 27.3 | -3.5 (-11.3..4.3) |

Test again on a later network: `node rl/eval.ts --policy rl/checkpoints/NAME.json --vs rl/checkpoints/NAME.json --search 300
--games 200 --rotate --seed 6000 --jobs 2 --compare-nosearch`. Turn it on only if the difference is positive with p < 0.05.

## Notes

- The `fame` in a rollout includes hidden Helen fame: rewards may use it, the state does not.
- The exported policy only fits the `encode.ts` it was trained with: `policyFromJson` checks the dimensions, but a
  changed feature meaning with the same size is not detected. Retrain after encoder changes.
- Old (version 1) checkpoints still load: `--resume` takes their weights, optimizer and pool (as snapshots at the
  checkpoint's update), and `export.py` exports them.
