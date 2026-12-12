# Captain

Choose **Solo test → Bots play them → Bot settings → Player → Captain · trained bot**. Each seat
can have a different player. For headless games, pass `{"policy":"Captain"}` as a bot's config.
The policy works with two to four players and uses the simple trial combat rules. Training uses
the game's standard random voyage cards. If players choose voyage cards themselves, Captain
ranks the routes available on each of its cards before committing one.

## What runs in the browser

The client bundles `src/captain-weights.json` and `src/captain-policy.ts`. It scores each row by
summing the active features times their weights. A matching client in a game against bots
receives only the public numbers for a choice and a request number. The server keeps the
action list, the bot's cards, its Helen memory and any private score adjustments. It submits
the ranked moves to the same room rules that handle human moves. In development demos the
server checks the scores before using them. If the browser does not reply within 350 ms,
the room switches to its own copy of the same policy. A valid late reply tells the server
that the tab is ready to score future decisions. It cannot replay the timed-out move.
A room update cancels outstanding work.

`src/captain.ts` constructs proposals for the draft, sailing, palace visits and trial combat.
It also handles bounded cargo improvements and exact six-face expectations for dice changes.
`src/bot.ts` supplies routine actions such as passing a response and resolving a storm.
The shared TypeScript player can also run directly with a local room. It requires no
checkpoint downloads, Python process or neural network runtime.

## Bundled checkpoint

The model in `1d4e3ab` has 57 coefficients, 1,166 bytes of JSON and version `3507420864`.
It uses the first 5,312 completed games. The files under `rl/runs/` are optional for play.
The training code changed between runs. These arguments reproduce the lineage with the
corresponding versions of the simulator.

| Code | Arguments to `node rl/captain-train.ts` | Checkpoint used | Games contributing to it |
| --- | --- | --- | ---: |
| `9b89b32` | `c01 450001 80 48` | `c01/g80.json` | 3,840 |
| `5eeb26d` | `c02 460001 120 64 rl/runs/c01/g80.json mixed` | `c02/g23.json` | 1,472 |

Keep the 120-generation schedule when reproducing generation 23. It sets the exploration
rate and the learning rate. The two stages up to this checkpoint included 86,670 hospitality
choices, 18,980 diplomacy attempts, 65,105 sack choices, 35,921 challenges and 34,030
accepted simple trials. Exploration promoted a random move 44,886 times.

With one seat against three Level 5 bots on seeds 890001–890096, this checkpoint won **82
of 96 games** (85.4%, approximate 95% interval 77.0–91.1%, even share 25%). It won
20, 22, 23 and 17 games in the four seat positions, each out of 24. All games finished.
Captain drafted Paris in all 96 games. The other bots declined all 128 challenges,
transferring 25 fame apiece. This comparison includes both of those strategic advantages.

In a separate two-player test against the installed `night2-best` PPO export, the same
checkpoint won **15 of 16** games on seeds 891001–891016. Captain won seven of eight as
Paris and eight of eight as Menelaos with heroes fixed. All games finished. Five challenges
went to simple trial combat. The PPO network used WebAssembly with sampled moves and
zero search time. This small sample has a wide approximate 95% interval of 72–99%.

Reproduce these two comparisons from `web/` with the bundled model. The second
command requires the same local PPO export.

```sh
node rl/captain-eval.ts Captain level5 890001 96 4 1
node rl/captain-eval.ts Captain night2-best 891001 16 2 1 fixed
```

### Browser checks

In Helium, the full TypeScript player returned the same ranked actions as Node on 15
sampled positions. These included hero selection, voyages, palace visits, challenges,
responses, simple combat, spoils and cargo. In a live demo the client returned the
same scores as the server on 28 requests spanning the draft, sailing and trials.
Scoring one three-option voyage 5,000 times took 5.9 ms after warmup. That measures
just the dot products, excluding route generation, networking and rendering.

In a separate isolated server check, the client deliberately delayed its first reply
until the server had already used its fallback. The server resumed sending decisions,
including a palace choice, and reached turn two after 37 scoring requests.

## Completed self-play runs

The [training history](captain-history.csv) lists all 200 generations. Each row counts
the games and actions for that generation. The cumulative column spans both runs, and
the bundled checkpoint is marked on the row for c02 generation 23. Elapsed time includes
thermal pauses. The exploration percentage applies to palace and challenge choices.

**Left map (%)** divides **Board exits** by **Ships** in completed games. It includes
practice opponents and counts each ship once. Over both runs, 29,796 of 42,236 ships
left the map (70.55%) and 12,440 stayed. The original logs recorded only exit totals,
so individual choices and learner-only rates are unavailable for these generations.

In the development Bot Lab, select **Bot runs → Player → Captain · trained bot** to play
matches. For training results, open **Training** and choose **Captain · c01** or
**Captain · c02**. The tab reads `rl/runs/NAME/progress.jsonl` as each Captain generation
finishes. On a checkout without the local logs, it reads the two published runs from
`captain-history.csv`. Use the commands below to train Captain. The dashboard's start,
continue and export controls apply to PPO.

The second run continued for all 120 generations. Together the two runs completed 11,519
games in 11,520 attempts. The completed games took 9,596,976 steps and produced the
following counts.

| Run | Completed | Hospitality | Diplomacy | Sack | Challenges | Accepted trials | Random promotions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| c01 | 3,840 | 67,063 | 14,057 | 48,294 | 27,553 | 26,583 | 31,011 |
| c02 | 7,679 | 102,478 | 19,310 | 92,890 | 38,697 | 35,035 | 50,934 |

Seed 465157 stalled after a player spent Sea God when no legal destination remained.
The trainer excluded this game from the update. After the rule fix in `bd21b54`, the
same deal and policies finished in 1,020 steps.

## Checkpoint selection

I compared the rounded first checkpoint with three later checkpoints on seeds
350001–350576. Every deal used an open draft with one player from each row. In each block
of 24 games, the players took every permutation of seats in lexicographic order, starting
in the table order. All 576 games finished.

| c02 generation | First-place points | Share | Mean fitness | Mean fame | Mean token fame |
| --- | ---: | ---: | ---: | ---: | ---: |
| 23, rounded | 142 | 24.7% | 0.0570 | 270.6 | 69.5 |
| 40 | 143 | 24.8% | 0.0877 | 281.4 | 74.6 |
| 80 | 134 | 23.3% | 0.0865 | 279.0 | 76.4 |
| 120 | 157 | 27.3% | 0.1289 | 284.1 | 79.5 |

Generation 120 led on all four measures, including the value of tokens held. It took
Paris 159 times compared with 140 for generation 23. Weighting all four heroes equally
gives first-place shares of 27.1% and 24.6% respectively. The overall lead of 2.6
percentage points is small enough to be explained by sampling variation. These games
inform model selection, so use new seeds to measure improvements. The client keeps
generation 23, which has independent results against both Level 5 and PPO.

## Training

Run commands from `web/` with dependencies installed. The examples use Node with TypeScript
support. On a version that needs the project's loader, put `--import tsx` after `node`.

```sh
node rl/captain-train.ts example 1200001 50 48 - mixed
node rl/captain-train.ts continuation 1300001 50 48 rl/runs/example/g50.json mixed
```

The arguments give a new run name, first game seed, generation count, games per generation,
starting weights (or `-` for `captain-start.json`) and table mix. The trainer uses one process.
It writes the starting model, a checkpoint after each generation and counters to
`rl/runs/<run>/`. These runs stay out of Git. Use a new name and fresh seeds for further
training. The second command warm-starts the weights and restarts the optimizer.

### Reading the exit logs

New training and hill-climb runs write `exits.csv` in the run directory. Each row identifies
one seat in a completed game by generation, game number, seed, seat number, hero and role.
The game number distinguishes repeated deals. Filter **Role** to `learner` for the players
whose results update the weights. Mixed games can also include a `practice` opponent
and a fixed `anchor`. Hill climbs label the `champion`, each `challenger` and any `anchor`.

- **Chose to leave map** is yes if the rules accepted a route to either exit at least once.
  A no includes games where the ship never had a chance to leave.
- **Left map** is yes if the ship actually left. A storm can interrupt a chosen route.

Each generation in `progress.jsonl` reports `seats`, `exits`, `stayed` and `exitRate`.
New runs also report `exitChoices` and `exitChoiceRate`. Training reports `learnerSeats`,
`learnerExitRate` and `learnerExitChoiceRate` separately. All JSON rates are fractions
between zero and one.

### How training works

Use `captain-export.ts` to round one checkpoint or average several checkpoints and round the
result. Evaluate the rounded file before copying it into the client. A fresh warm start can
read an older checkpoint with fewer features. It supplies the starting values for new features.
Evaluation and export require a complete model.

```sh
node rl/captain-export.ts rl/runs/example/g45.json rl/runs/example/g50.json > rl/runs/example/candidate.json
node rl/captain-eval.ts rl/runs/example/candidate.json Captain 1350001 240
```

Each perturbation produces two players with equal and opposite changes to the same weights.
They meet at a shuffled table. The difference between their final rewards determines how
far to move along that direction. Adam averages these estimates, with decreasing noise
and learning rate. The default `four` mode tests two pairs per game. In every six games of
`mixed` mode, one game is a duel, one has three seats and four have four seats. Some
opponents keep a preference for hospitality, diplomacy, sacking or challenging throughout
the game. This exercises responses to different opponents as the policy improves.

A separate seeded stream sometimes promotes a random option at a decision. The probability
falls from 18% to 5% over a run at palace visits and challenge opportunities. The rate is
double for draft picks, half for challenge responses and 18% of that rate for sailing.
Live play and tournaments disable this exploration. All actions still go through the rules.
The log counts each participant in a fight, so two fight entries mean one accepted challenge.
Sacked palaces and alliances are counted on the final board. Unfinished games are logged
and contribute no update. A batch below 95% completion stops the run.

Heroes start with one token per rival, up to three. Each token scores 25 fame only
while held by a hero other than its original owner. A loss or refused challenge
transfers one available token. An empty stack pays nothing. The training bank
counts only scoring tokens. Exiting doubles the score, including those tokens.

The optimizer uses 36% first-place share plus the following terms averaged over rivals.

| Weight | Contribution against each rival |
| --- | --- |
| 30% | +1 for a higher final score, −1 for a lower one, 0 for a tie |
| 18% | Hyperbolic tangent of the final fame difference divided by 140 |
| 16% | Hyperbolic tangent of the difference in physical token value divided by 50 |

The last term rewards taking tokens even when a transfer would not change the finishing order.
Tournament wins use actual game fame alone.

## Simulator checks

I compared each optimization with its predecessor on identical deals. Each pair of builds
played six batches of 16 games, alternating which build went first. Both returned the same
scores, banks, heroes, move counts and outcomes on every deal. CPU seconds measure the
work of the process and exclude most of the time it spent paused.

| Change | Seeds | Steps per build | CPU seconds before | CPU seconds after | Games per CPU second gained |
| --- | --- | ---: | ---: | ---: | ---: |
| Route reuse and fewer storm previews, `2822967` | 310001–310096 | 93,748 | 27.211 | 22.134 | 23% |
| Skip inactive seats and unavailable moves, `c985833` | 325001–325096 | 81,869 | 22.710 | 18.958 | 20% |
| Reuse storm intersections and skip unreachable choices, `9a5eb84` | 326001–326096 | 81,763 | 20.402 | 19.193 | 6.3% |

The first comparison used four Captains. The second included two- and three-player tables
and a Level 5 opponent in one game per batch. Both used their starting coefficients and
13% strategic exploration. The different mixes mean the percentages should be read
separately. An additional comparison of 12,672 origin and wind combinations, including
shipwrecks, rotations and palace closures, found identical routes.

On seeds 320001–320024, the second optimization cut attempted actions from 70,136 to
29,785 with the same 21,621 accepted actions. No game rule checks were bypassed for a
move the bots actually played.

## Hill climbing after self-play

An eight-round pilot starting from the bundled weights played 176 games, testing
three challengers at a time. One change to cargo priorities advanced in the pilot.
Its eight paired deals were too few to justify replacing the bundled model.

```sh
node rl/captain-hill.ts pilot 592001 8 src/captain-weights.json 4 8
node rl/captain-hill.ts polish 1800001 32 rl/runs/continuation/g50.json 16 64
```

The last two arguments give the number of deals in the first tournament and the number of
paired deals for the challenger. Each round tests three variations of one part of the policy.
All four models play each initial deal four times, rotating through every seat. If a variation
leads on fitness, it plays the current champion on fresh deals twice, exchanging seats. The
two- and four-player games divide the table equally. A third player keeps the original
checkpoint in three-player games.

Promotion requires at least as many first-place points and a fitness gain above 0.75 paired
standard errors, with a minimum gain of 0.001. This is a search heuristic. Estimate the
winner's strength separately on new seeds. The run saves the current champion after each
round as `gN.json` and records each challenge in `progress.jsonl`. To avoid overlap between
runs, reserve `rounds × (first tournament deals + paired deals)` seeds.

## Reproduce a comparison

```sh
node rl/captain-eval.ts Captain level5 1400001 120 4 1
node rl/captain-eval.ts rl/runs/example/g50.json rl/captain-start.json 1500001 240 4 2 fixed
node rl/captain-eval.ts Captain night2-best 1600001 60 2 1
node rl/captain-eval.ts Captain night2-best@300 1700001 24 2 1 fixed
```

Each side may be `Captain`, a coefficients file, `level1` through `level5`, or the name of an
installed PPO export. A missing PPO export stops the run. PPO uses its headless settings,
including sampled actions and zero milliseconds of search. Append `@300` to the PPO name to
use the live server's 300 ms search budget. Timed searches depend on machine load and cannot
be replayed exactly from a seed. Each game uses the next seed.
The last two numbers specify table size and number of candidate seats. Every combination
of seats rotates in turn. Use multiples of four games for one candidate at a four-player
table, six for two candidates and two for duels. The optional `fixed` flag assigns Paris,
Menelaos, Odysseus and Talthybius in order, truncated to the table size. An open draft is
the default. The players compete individually even if several seats use the same model.

The JSON report on standard output includes the share of first places, split ties, an
approximate 95% Wilson interval, seat and hero totals, action counts, elapsed time and CPU time.
Progress goes to standard error. An unfinished game earns zero points and sets a failing exit
status. Use fresh games for final comparisons after choosing and rounding the coefficients.

## Updating the map estimate

`captain-exit.ts` uses value iteration to estimate the number of voyage cards needed to
leave the board. It considers all 64 winds, the option to burn a card and the weeks a palace
stop usually costs. This is a route estimate. Live movement legality still comes from
`reachableFor`. Regenerate it after a board or voyage card change.

```sh
node rl/captain-exit.ts > src/captain-exit.json
```

## Evolutionary-Diplomacy

Select **Evolutionary-Diplomacy** in the player menu or use
`{"policy":"Evolutionary-Diplomacy"}`. This bundled policy runs on the server
and in headless games. It uses Captain's actions and starts from the original
weights with a preference for negotiations and more accessible palaces.

The diplomacy option adds 0.4 to fitness per alliance held at game end. It
cycles through palace, voyage, palace and cargo mutations. Promotion retains
the usual paired comparison and requires at least as many first places as the
incumbent. To reproduce the 952-game training run from the web directory,
use a fresh run name and export to a separate file.

```sh
node rl/captain-hill.ts diplomacy-replay 783000 16 src/captain-weights.json 8 20 --diplomacy
node rl/captain-export.ts rl/runs/diplomacy-replay/g16.json > /tmp/diplomacy-replay.json
node rl/captain-eval.ts Evolutionary-Diplomacy Captain 891000 300 4 2 fixed
```

In that evaluation, each model played 600 seats across 300 games. Diplomacy
chose negotiations 882 times and held 152 alliances at game end. Captain chose
negotiations 264 times and held 53 alliances. Mean fame was 185.13 and 190.32
respectively. The results describe this matchup under the current scoring rules.

## Allied palace economy

Both evolutionary players use `src/captain-economy.ts` in live and simulated
games. Eight coefficients value storage, printed fame, gift face, soldiers,
future stacking potential, merging, transfers and spending. Only newly drawn
singles can flip. Replacement requires a better gift in the same storage pool.
A transfer moves surplus to an open slot or a compatible stack at another
neighboring palace of the same hero. When an
alliance card permits payment from a nearby ally, the model compares the
improvement in roll odds with the value of the goods and defenders consumed.

The hill trainer's `--economy` option alternates economy, palace and voyage
mutations. It adds one fitness point per 30 points of final allied gift fame.
Combining it with `--diplomacy` retains the alliance reward without applying the
initial diplomacy adjustments a second time. To continue training, use fresh
run names from the web directory.

```sh
node rl/captain-hill.ts economy-next 1010000 25 src/captain-weights.json 12 24 --economy
node rl/captain-hill.ts diplomacy-next 1010000 25 src/diplomacy-weights.json 12 24 --economy --diplomacy
```

For the first training run, both models started from their weights at commit
07176a2 with all eight new coefficients zero. The first seed was 925300.
Across 25 rounds each, Evolutionary played 1,872 games and Diplomacy played
2,160. Comparing the first and last checkpoints on 300 validation games per
model favored the first checkpoint for overall fame and wins. Both shipped
checkpoints preserve the previous non-economic weights.

Each row below compares the selected model with its own previous version in
600 fresh four-player games from seed 997200, with two seats per version and
rotating assignments across fixed heroes. All games completed. Fame is per seat.

| Model | Previous fame | New fame | Previous ally gifts | New ally gifts | Stores | Merges | Transfers | Ally payments |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Evolutionary | 188.96 | 195.99 | 0 | 1.20 | 412 | 44 | 0 | 0 |
| Evolutionary-Diplomacy | 183.86 | 185.34 | 0 | 4.84 | 1,818 | 248 | 4 | 1 |

The transfers and payments occurred too rarely to estimate their effect on wins.

## Trade and spending

During trade, evolutionary bots consider one-for-one and two-for-one exchanges
between neighboring palaces. They estimate what each side can keep after the
swap, valuing soldiers and opportunities to stack. Each bot makes at most one
offer per turn and independently checks incoming offers. These decisions use
public palace goods. A surplus gift that would otherwise return to the pool
can give both players a reason to accept.

The Oracle planner compares theme credit with ship fame lost, the remaining
turns and hand capacity. An alliance card can combine eligible ship cargo and
goods from adjacent allied palaces. The bot checks whether payment improves
the roll before staging the card. A canceled attempt does not count as a paid
roll. The trading and purchase counters appear in Bot Lab and tournament logs.

The commerce trainer mutates barter, Oracle budget, payment and transfer weights.
It uses normal fitness and retains the alliance incentive for Diplomacy. Counts
of trades or purchases do not earn training rewards. The bundled models were
trained for 14 rounds from the weights at dbc48b4 with these commands.

```sh
node rl/captain-hill.ts commerce-captain 1126400 14 src/captain-weights.json 9 16 --commerce
node rl/captain-hill.ts commerce-diplomacy 1126400 14 src/diplomacy-weights.json 9 16 --commerce --diplomacy
node rl/captain-eval.ts Evolutionary-Diplomacy Captain 1160300 600 4 2 fixed
```

Evaluation used the exported round 14 models. Use fresh run names and export
each checkpoint with `rl/captain-export.ts` before evaluating a new run.
On the 600 four-player games the bots accepted 68 swaps, transferred 38 gifts
within their own networks, bought 690 theme cards and paid for 546 diplomacy
rolls. Six paid rolls used allied gifts. Each model played 1,200 seats.
Mean fame for Evolutionary was 193.58 and Diplomacy was 188.25. On the same
seeds with the earlier code these means were 190.73 and 187.28 respectively.
Both sides changed, so this comparison does not isolate the effect of any
one decision.
