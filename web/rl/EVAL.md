# Measuring policy strength (rl/eval.ts, rl/league.ts)

All commands run from `web/` with plain `node` (no tsx). Both scripts play real games with the rules engine (`sim.ts`); the
policy runs in `policy.ts`, as it does for a trained bot in the lobby.

## Quick answers

| Question | Command |
| --- | --- |
| How strong is it against difficulty-4 bots? | `node rl/eval.ts --policy FILE --games 400 --rotate --jobs 6` |
| Is it better than the bot, in which seats, with which heroes? | add `--baseline` |
| How does it play one hero? | add `--force-hero Paris` |
| Does it beat another policy? | `node rl/eval.ts --policy NEW --vs OLD --layout 2v2 --games 240 --jobs 6` |
| Promote a checkpoint? | `node rl/league.ts --promote NEW.json --best BEST.json --games 240` (exit 0 = promote) |
| Rank many checkpoints and bots | `node rl/league.ts A.json B.json C.json --bots 1,2,3,4 --games 48 --jobs 6` |
| Training loop (train.py) | `node rl/eval.ts --policy FILE --games 200 --rotate --sample --seed 1000 --jobs 4 --json` |

Speed on this machine (M5 Pro, 6 jobs): 200 games against bots take about 25 s (0.6-0.8 s a game per core). A game that runs
into the decision cap costs about 7 s (4000 decisions). Difficulty numbers are `botPreset(N)` as in training: `--difficulty 4`
is the strongest preset, which the lobby labels "5".

## Games, seeds and seats

The games form blocks. A block plays one seed once in each seat layout of the rotation: game g uses seed
`--seed + floor(g / R)` and layout `g mod R`, with R layouts.

- No `--rotate`: R = 1, the agent plays the `--seats` seats (default 0), seeds `--seed`, `--seed`+1, ...
- `--rotate`: the `--seats` layout shifts round the table; for one seat R = 4. `--games 400 --rotate` = seeds 1..100, each
  in all 4 seats. Use a multiple of 4.
- `--layout 1v3|2v2|3v1`: every set of 1, 2 or 3 seats (R = 4, 6, 4). For head-to-head games.

The same `--seed`, `--games` and layout always give the same games, with any `--jobs` (each game has its own random
sources). Two policies evaluated with the same arguments meet the same deals and dice; the baseline uses this.
For the training loop keep one fixed `--seed`, so two evals differ by the policy only, not by the seeds. To check that
a result is not tuned to the eval seeds, run once more with another `--seed` (for example 100000).

`--sample` (the default; as in training) samples the policy's move; `--greedy` takes the argmax. `--temperature T` scales the
logits. `--force-hero NAME` makes the agent seats pick NAME when it is still free at their pick; `forceHero.rate` says in
which share of the games they got it (the pick order is rolled, and bots pick first in some seats).

## Scoring

- A seat wins a complete game when it has the most fame (true final fame with Helen); ties split the win.
- Against built-in bots, a game that is **truncated** (`--max-decisions`, default 4000 policy decisions, or
  `--max-steps`) or **stalled** (nobody can move) is a **loss for the agent**, whatever the fame. A frozen game cannot
  count as a win.
- `winRate` is over all games; `completeWinRate` over complete games only. A large gap means the policy stalls games.
- Head-to-head (`--vs`, league): the stall seat (most of the last 200 decisions) loses a truncated game and the other
  side wins it; a stalled game gives each side its fair share.
- `fairWinRate`: the share of an even player (1 seat of 4 = 25%; 2 seats = 50%).
- `margin`: agent seat fame minus the best fame of the other side (positive = it won), mean with its standard error.
  It is less noisy than the win rate and shows "how far" from winning.

## Reading the tables

```
policy vs bot-d4: 400 games (380 complete, 20 truncated, 0 stalled), 140 decisions/game, fair win 25.0%
            games  win%     95% CI   win% complete  fame  margin±se
all           400  31.0  26.7..35.7           32.6  80.1  -30.2±4.1
seat 0        100  ...                                         (one row per agent seat)
Paris         120  ...                                         (one row per hero the agent seat played)
```

- The 95% CI is a Wilson score interval: with 95% confidence the true win rate is inside. Two policies whose intervals
  overlap a lot are not shown to differ; use the paired test below.
- Per seat and per hero rows have fewer games; their intervals are wider (100 games: about +-9 points).

With `--baseline` the built-in bot (`--difficulty`) also plays the agent seats of exactly the same games, and a third
table prints policy minus bot:

```
        games a/b  win% a  win% bot  Δwin pts       95% CI       p  Δmargin        95% CI
all       400/400    31.0      25.0      +6.0    0.9..11.1  0.0213    +21.5    12.0..31.0  paired
seat 0    100/100    ...                                                                     paired
Paris     120/52     ...                                                                     (unpaired)
```

- **all** and **seat** rows are paired: the difference is taken game by game (same seed, same seat), which removes
  most of the deal and dice noise from the fame margin. `p` is the two-sided p-value of "no difference".
- **hero** rows are unpaired (the policy and the bot do not pick the same heroes): a two-sample difference with a wider
  interval. With `--force-hero` both play the same hero in most games.
- The answer to "is this policy better than the difficulty-4 bot": the `all` row, Δwin interval above 0 (p < 0.05).
  "In which seats, with which heroes": the rows whose interval is above 0 (or below: worse).
- Note: with `--rotate` the bot baseline is exactly 25% overall (the same bot plays the same game in all 4 seats, so one
  of the 4 wins); per seat and per hero it is not.

## How many games

Half-width of the 95% interval of a win rate p after n games: 1.96 sqrt(p(1-p)/n). So n = 3.84 p(1-p) / h^2:

| win rate | +-10 points | +-5 points | +-3 points | +-2 points |
| --- | --- | --- | --- | --- |
| 10% | 35 | 140 | 385 | 865 |
| 25% | 72 | 290 | 800 | 1800 |
| 30% | 81 | 325 | 900 | 2020 |
| 50% | 96 | 385 | 1070 | 2400 |

- The difference of two unpaired win rates needs twice the games for the same interval. Win/lose pairs are only weakly
  correlated, so the paired win difference gains little; the paired fame margin gains more.
- To see a 5-point gain over the bot (30% vs 25%) with p < 0.05 most of the time (80% power) takes about 650 games with
  `--rotate --baseline` (the rotated bot baseline is exactly 25%, so only the policy's variance counts), about 1200 per side
  when the two are unpaired.
  For quick checks use the margin and the per-update trend; for decisions use 400+ games or the league's promotion test.
- Per hero: one hero gets about a quarter of the seat-games (if the policy does not always pick it); per seat exactly a quarter.

## Head-to-head and league

`node rl/eval.ts --policy A --vs B --layout 2v2`: A plays two seats, B the other two, all 6 seat pairs on each seed
(fair win 50%). `--layout 1v3`: A in one seat against three seats of B (fair 25%).

`rl/league.ts` plays every pair of entrants 2 vs 2 on the same seeds (round robin; Swiss above 8 entrants or with
`--swiss`: each round pairs neighbours in the current table, no pair twice when it can avoid it). Entrants: weight files,
`bot-dN` (built-in bot of difficulty N; `--bots 1,2,3,4` adds them; `--bots ""` none), `random`. A Bradley-Terry fit of
all match scores gives a rating on the Elo scale (bot-d4 = 0; +100 Elo = 64% expected score 2 vs 2) with a 95% interval
from the fit's information matrix. Text by default; `--json` prints {anchor, table, pairs}.
The intervals treat games as independent; the 6 games of one seed are correlated, so read them as slightly too narrow.

Promotion: `node rl/league.ts --promote NEW.json --best BEST.json --games 240` plays 40 seeds x 6 seat pairs. The unit is a
seed block (mean score of its 6 games); a one-sided test of "mean > 50%" gives p. PROMOTE when p < `--alpha` (0.05). Exit
code 0 promote, 2 keep. With 240 games it detects about a 60:40 edge most of the time; a smaller edge needs more games.

## Toward "superhuman"

The built-in bots are not the ceiling: beating difficulty 4 says the policy beats a hand-written heuristic, not people.
A claim about human strength needs games against people, rated on the same scale.

What exists: a trained network plays any lobby seat ("Trained network: NAME", `policy-bots.ts`, `BotConfig.policy`), with
the weights file name in the seat's botConfig. The room server saves every room as `web/rooms/ID.json` (seats with
name, bot flag and botConfig; the whole game state); the end screen already computes each hero's final fame
(`server.ts`, `playerFame(room, color, true)`). Nothing collects finished games in one place, and human seats have no
stable identity besides the seat name and the per-room token.

Proposal (not built):

1. **Game log.** When a room's game reaches phase `complete` (or is abandoned after N turns), the server appends one JSON
   line to `web/rooms/games.jsonl`: room id, time, rules/board version, `configuration`, and per seat: kind (human, bot,
   network), player id, bot difficulty or network name plus the weights file's hash and `update`, hero, final fame,
   rank, number of turns played by a human (a human who left early is marked). Player id: a random id the browser keeps
   in localStorage and sends on join (no names or e-mails in the log). Games with fewer than 2 human turns per round, or
   with `devTools` changes (undo by the dev panel, scenario loads), are marked and left out of ratings.
2. **Rating.** Treat each game as a ranking of 4 seats: Plackett-Luce (the multi-player Bradley-Terry) or, simpler,
   split each game into the 6 seat pairs and fit Bradley-Terry as `league.ts` does, with entrants = human player ids,
   `bot-dN` and network versions. The bots anchor the scale, so human and network ratings compare through them.
3. **Report.** `node rl/league.ts --games-log rooms/games.jsonl` (a future option): rating table with intervals, plus the
   network's win rate in games with at least 2 humans, against the 25% fair share, with a Wilson interval.

What "superhuman" would then need: the network's rating above the best regular human players with non-overlapping
intervals, from enough games: at about 35% vs a 25% fair share in 1-network-3-humans games, +-5 points takes about 350
games; separating it from a strong human by 100 Elo takes a few hundred games each. Until such a log exists, the honest
claim is "better (or not) than the difficulty-N bot", from the `--baseline` table.
