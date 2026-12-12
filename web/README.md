# Stormy Seas web prototype

Bun manages packages and scripts; the server, tests, and dev script still run
on Node. Run `bun install` and `bun run dev` in this directory. This starts both the
room server and Vite. Press Ctrl+C to stop them. Open the Vite URL, host a
game, and share the invite link. Up to four people can join before the host
starts the game. The development server restarts when rules or board data change.

## Saving and resuming

Choose **Resume a saved game** in the same browser profile and on the same site
where you joined. Each game offers your own seat, even after hero selection
changes your color. Only the host can delete a game for everyone.

The browser stores a private token for each room. Anyone sharing that browser
profile can use its remembered seats, so use separate profiles for different
people. For local testing, additional tabs can join the same lobby as other
seats. Those extra seats last for the tab. The first seat is the one remembered
after all tabs close.

A room link, name or color alone cannot reclaim a seat. Clearing site data,
closing a private browsing session or switching devices loses access unless
you still have a tab with your original seat token. To retain a game from the
previous version, reload its original open tab after updating. Older saves
without a surviving token stay private on disk.

The server stores each room in `rooms/<roomId>.json`. Override the directory
with `STORMY_STATE`. A trailing `.json` is stripped from the directory name.
Old single-file state is not migrated. The server loads rooms on demand and
releases idle rooms after one minute by default (`STORMY_ROOM_IDLE_MS`).
A save includes the current game and a base snapshot with successive undo
patches. Existing full-snapshot histories convert on the next recorded move.
Keep room files and connection URLs containing tokens private.

## Development checks

Run `bun run benchmark:rooms 16 100 4` to exercise 16 concurrent games with
four seats each. The benchmark starts an isolated room server, changes a
setting 100 times per game, waits for each player's WebSocket update, and
reports throughput, latency and final save size. It uses a temporary directory.

Run `bun run test` for the web tests, `bun run typecheck` for every TypeScript
module, and `bun run build` for the client production build. The server and
all rule modules in `src/` are TypeScript; Svelte components import them
directly. `server.js` remains the compatible entry point for existing launch
commands. Shared room and wire types are in `contracts.ts`.

Rule modules that import `node:crypto` (`turn-game`, `theme-cards`,
`storm-resolution`, `storm-group`, `random`) run only on the server; browser
code uses the pure helpers in `palaces.ts`, `game-state.ts`, `board-sites.ts`,
`palace-gifts.ts`, `ship-slots.ts` and the other modules.

Drag matching scalable gifts onto each other in cargo staging, palace views and upkeep,
payment staging, or ship cargo to combine them. A stack uses one capacity slot;
its fame and highlighted scoring cell follow the printed value curve (capped
at the final cell). Tokens that can be turned over show a “flip” badge.
Auto load merges matching gifts into cargo already aboard before using empty
slots. Auto merge combines matching staged gifts without loading them or
changing their faces.
Light cargo shows one gift at a time in its ship slot. Click it to cycle through
the other light gifts; drag the visible gift to staging or payment to use it.
Shift-click a ship gift to send it to the open payment or staging area;
this also works on the currently visible light gift without cycling it.
Newly drawn light gifts also have a separate Flip button when clicking cycles.
Click a stack in staging or a palace area to separate its original tokens.
Newly drawn components can then be clicked individually to flip; old gifts
retain their original flip restrictions. Splitting stored palace gifts sends
any tokens above palace capacity into circulation.

Payment staging can separate or regroup selected components without changing
ship capacity. Spending or discarding a stack returns every physical token to
its appropriate discard pile, and partial payments leave the remaining stack
aboard. Stack images and face metadata come from `data/gifts.csv` and
`data/gift-pairs.csv`; refresh them from the repository root with
`python3 scripts/export_web_gift_catalog.py` followed by
`python3 scripts/export_web_gift_stacks.py` (also included in the full gift export).

The Settings button below the ship offers an admin mode for jumping between
phases and dragging the ship or storm, alongside local display options for sea
hover highlighting and the board geometry overlay, plus a link to the room’s
state viewer. The storm’s sea is shaded by default and can be hidden in
Settings. Settings are saved in the browser. The host controls admin mode.

For a live, read-only view of the complete state of a room, open
`/state?room=ROOM_ID` using the room ID from its game URL. It includes deck
order and hidden identities, and refreshes every two seconds. This view requires
a seat token for that room in the same browser profile.

Shift-click the voyage, theme, or hosting deck to open its Typst card grid in a
new tab. After changing those designs or their data, regenerate the previews
from the repository root (Typst and its project dependencies are required):

```sh
scripts/export_web_card_previews.bash
```

The testing flow uses the blue ship as its single active player. New games
place the blue ship in the Greece and Troy box; the upper circle is its
movement origin. At each turn's start it receives four voyage cards: winter for
turns 1–3, spring for 4–6, summer for 7–9, and autumn for 10–12. Upkeep is
shown but skipped. The first card in the hand is selected automatically. Click
another card to change the selection, then click a highlighted destination, or
pass the selected card if no destination is suitable. After consuming a card
the first remaining card is selected automatically. Entering dark-blue water
costs two movement points. Routes entirely in light-blue water may bend using
the highest number on the card. Unknown shades cost one point and cannot be
used to bend, except that a palace with obscured water can start or end a
route through light water. Storm cards advance the storm when consumed by a move or
pass, not while previewing a selection. Thebes can be entered only when the
ship starts its card play on one of the three circles immediately outside it.
Arriving at a palace discards unused voyage cards and offers an approach;
choosing hospitality draws a card. At the end of each voyage, draw one theme
card plus one per distinct sea traveled through, up to a seven-card hand. The
compact hand sits at the lower left of the board; hover or select a card to
raise it. When multiple routes reach a destination, the app records the
lowest-cost route it selects. Running out of voyage cards at sea skips
hospitality. After hosting, resolve the Helen exchange. At an oracle site,
continue past the Oracle placeholder; at other palaces, end the sequence to
finish the encounter.

Face-down Helen tokens start at the fixed palaces in `src/helen-setup.ts`
(2 × players + 5 tokens; see the rulebook Helen setup table). Their identities stay on the
server except when the acting player privately compares or looks at a token.
When comparing two Helens, click each token to reveal or hide its reverse and
use Swap Helens to exchange them. The Helen step follows the four exchange
cases in the rules; nearest means the nearest other palace with a token,
measured in board pixels. Hospitality cards are drawn from the shared deck.
Numeric and rank-based gift amounts are drawn on request into staging, opening
the ship modal. Load gifts into compatible slots before selecting Depart port;
gifts left in staging return to the supply. Either side can be shown by
selecting a token twice. Cards with `X` require a manually supplied gift count;
negative or other unsupported effects and card text must be resolved manually.
Rewards described only in card text, Oracle actions, theme-card effects and
scoring are not yet implemented. The game finishes after the twelfth turn
without calculating a score. Start a new game from the completion screen to
reset the room and play again.

In the ship modal, select or drag a gift to a highlighted compatible slot.
Black slots accept heavy gifts, red slots accept medium gifts, shared
red-and-black slots accept either, and the yellow slot holds any number of
light gifts. Other slots hold one gift each; the Helen slot does not accept
gifts. Selecting a gift twice flips it. If the other face does not fit its
current slot, the gift returns to staging. Existing saved cargo is checked on
reconnect, and invalid placements return to staging. The storm moves when a
storm card is played. Existing rooms retain their board pieces and decks when
the testing turn state is initialized, but an already selected prototype voyage
is returned to its deck's discard pile. Room links grant access to the whole
game; there are no accounts or private player hands yet.

Hospitality card rules in `src/hospitality-data.json` are generated from the
same local `data/hospitality.csv` used for the printed card exports. After
updating and exporting that data, run `python3
scripts/export_hospitality_data.py` from the repository root. The palace names,
ranks, and mapped grid IDs in `src/palaces.json` are curated from the board and
should be reviewed alongside artwork changes.

To regenerate gift tokens and the gift reference from the local Typst data and
artwork, run `scripts/export_web_gifts.bash` from the repository root. It
requires Typst, Python 3, and `cwebp`; the paired gift data must already be
available at `data/gift-pairs.csv`. The export also regenerates `gifts.json`
with each face’s weight from the gift data.

The board is a web-sized 1829 × 1225 PNG converted from the supplied TIFF.
Marker positions are curated from the new artwork in
`scripts/update-board-sites.py` (the legacy `board-layers` belong to the
previous board). Run `python3 scripts/update-board-sites.py`, `python3
scripts/extract-grid.py`, `python3 scripts/extract-land.py`, and `python3
scripts/extract-seas.py` in that order after correcting the corresponding
scripts. The fitted sea lattice and coastal connections need visual review; its
Libya palace and the winged Thebes circle are movement destinations. Saved
rooms with the previous board are migrated on their next connection, preserving
ship, gift, storm, and Helen positions.

Each palace's cluster of visited cubes has a rotation and distance in
`src/palace-visitors.json`. Run `python3 scripts/place-palace-visitors.py`
(NumPy, SciPy, and Pillow) after moving palaces or changing the board, token, or
cube sizes; it keeps every cluster on land and prefers blank parchment near its
own palace. Review the result on the board, because a few cramped Cyprus
palaces have no spot clear of their printed names.

Regenerate the shared CSS palette from Typst with `python3 scripts/export_web_colors.py`.
The color palette page (`/color-palette`) groups every color the app uses: seasons,
each season's four voyage stages, heroes, gift weights, phases, interface tokens,
and recurring hard-coded values. Click a black label to copy the variable name
without the leading `--` (or the hex value). Game phase colors are editable in
`src/phase-colors.css`; voyage, storm, shipwreck, and repair colors follow the current
season by default. The four voyage shades have separate variables.

The Helen Year deck is first in the deck tray. The opening Summer card stays
face up after the first draw. Each new season card replaces it, and other Year
cards leave the season card in place.

Regenerate the web season colors from Typst with `typst query --root .
typst/outputs/season-colors.typ '<season-colors>' --field value --one >
web/src/season-colors.json`.

Regenerate directional card data from the Typst card source with `typst query
--root . typst/outputs/voyage-data.typ '<voyage-data>' --field value --one >
web/src/voyage-data.json`.

### Board highlighting geometry

`src/board-grid.json` is the existing movement lattice, in original 1829 × 1225
board-image pixels. `src/board-land.json` holds the traced land paths and label
positions in the same coordinates. `src/board-geometry.ts` exposes `seaNodes`,
`seaEdges`, `landRegions`, `boardViewBox`, and `edgeId(a, b)`; sea node IDs are
`col,row`, and edge IDs combine the two node IDs in sorted order (for example,
`edgeId('7,1', '8,1')`). The sea lattice and especially coastal edges are
inferred and need review against the artwork; changing them can affect
movement, so verify game rules before editing the grid.

`BoardHighlights.svelte` accepts arrays of IDs through `nodes`, `edges`, and
`regions`, for example:

```svelte <BoardHighlights nodes={['7,1']} edges={[edgeId('7,1', '8,1')]}
regions={['cyprus-south']} /> ```

Import `edgeId` from `board-geometry.ts`. Pass reactive arrays to update
highlights. The overlay shares the board image's viewBox and scales with the
existing chart zoom; it does not intercept pointer events. For development
inspection, temporarily pass `debug={true}` to `BoardHighlights` to see paths,
nodes, connections, and IDs. Zoom in to inspect the small connection labels.
The debug view is local to the browser and does not change the game state.

To regenerate land geometry, install Python 3 packages Pillow, NumPy, SciPy,
and Matplotlib, then run `python3 scripts/extract-land.py` from this directory.
The script segments the parchment color, bridges the printed dashed boundaries
using editable pixel-coordinate polylines, and traces the component containing
each named seed. Adjust `dividers` and `seeds` in the script to correct or add
a region, then regenerate and inspect the debug view. For a local hand
correction, edit a region's SVG `path` in `src/board-land.json` (and its label
`x`/`y` if needed); regeneration overwrites these edits, so incorporate durable
corrections in the script. The upper-left title overlaps the Lukka coastline,
and printed icons and dashed lines can obscure boundaries, so review these
areas by eye. Keep IDs stable if game code refers to them. The source image is
never modified.

Named sea hover uses the five sea paths in `src/board-seas.json`, separate from
the individual movement circles. The same file records a `sea` ID and a `shade`
(`light`, `medium`, or `dark`) for each grid node. Both the browser and server
can import `seaDataForNode(id)` from `src/sea-data.ts`; an unknown node returns
`null`, and an entry's `sea` or `shade` can also be `null` when the image does
not establish it. `confidence` describes the proportion of sampled blue pixels
matching the most common shade, not rules certainty. These values are artwork
classifications used by movement; verify uncertain or incorrect values against
the board.

Run `python3 scripts/extract-seas.py` after regenerating land or grid data. The
script bridges editable sea-boundary lines and samples the three main blue
colors near each circle. Palace and storm artwork, printed lines, and circles
on sea boundaries can obscure classifications: use the development geometry
view to review shade labels (`?` means unknown) against the board. To make a
durable correction, add an entry to `src/board-sea-overrides.json`, for example
`{"7,1":{"sea":"lykion-pelagos","shade":"medium"}}`, then rerun the script. The
example illustrates the format; check the artwork before assigning values.
Overrides take precedence over extraction, and a value can be `null` to mark it
unknown. Adjust the script's divider points or sea seeds to correct region
outlines. Review the classifications before using them to enforce movement.

Regenerate the Helen and princess reverse images with
`scripts/export_web_helens.bash` after changing their Typst artwork or token
data.

Expert tokens are compiled from `data/experts.csv` and `typst/lib/experts.typ`
with `python3 scripts/export_web_experts.py` from the repository root. This
updates `web/experts.json` and `web/public/experts/`. Expert hospitality cards
add their named expert alongside their normal gift draw. Experts occupy medium
cargo spaces, use the same image on both faces, and return to a separate expert
pool when discarded. Their abilities and fame are not implemented. Run
`python3 scripts/export_hospitality_data.py` after changing expert assignments
in the hospitality CSV.

### Player order and phase handoffs

New games show a welcome panel before the first ship enters. The server shuffles
participating heroes once, places Paris first when present, and persists that
order. Ships enter at the upper circle of the departure box when their first
voyage begins.

For each voyage card play, participating players first choose and commit one card
in the saved player order. Ships and the storm cannot move during selection. Once
everyone has committed, the server compares the printed priority values and
automatically resolves the cards from lowest to highest (saved player order breaks
a tie). Each player chooses storm timing and moves using their committed card,
then control advances after that card and its storm effects finish. Cards cannot
be changed during resolution. The remaining players then commit their next cards.
Hands, commitments, and the resolution order persist across reconnects.
Arriving at a palace parks the ship for the rest of that voyage, but preserves
the player's remaining cards and participation in priority comparisons. Those
cards cannot sail the ship away; storm cards still advance the storm. The server
records each player's first palace arrival in chronological order in
`game.palaceArrivals` (player color and palace ID), persists it across reconnects,
and resets it at the start of the next numbered turn. Encounters wait until all
players finish their voyage cards. Each
player then resolves their encounter and repair in order, using **Pass to…**
to hand control to the next player. Upkeep runs once when the numbered turn advances: every hero
first generates gifts for their own allies at the same time, privately, choosing what each ally
stores. Heroes whose allies share a land region or sea with another ally then trade in turn order.
Gifts move freely between a hero's own neighboring allies; a trade with another hero's ally is
proposed and only goes through when that hero accepts. Traded gifts are stored on arrival when
there is room. Circulating gifts return to the pool when trade ends. Solo testing controls the active hero
through this same sequence and follows all participating heroes automatically.

Saves from before phase handoffs keep their previous full-turn flow until a new
game is started. Saved phase-based games adopt priority selection on reconnect;
a storm already in progress finishes first.

The browser board image is a lossless WebP derived from `public/assets/board.png`. After updating the board PNG, regenerate it with `cwebp -lossless -z 9 public/assets/board.png -o src/assets/board.webp` from `web/`. The PNG remains the source for the board geometry extraction scripts.

After you change a deck back or the Sequence of Play image, run `scripts/export_web_tray_images.bash` from the repository root to refresh the small tray images.

Run `bun run benchmark:swap` to measure local WebSocket swap acknowledgements in a disposable room. Add `-- --state rooms` to include a temporary copy of an existing room directory in the load; the original directory is never modified. This measures local server and socket processing, not browser rendering or internet latency.

The game client connects with `view=game-v3`. The server sends that socket its whole view once as `{view}` and every later update as `{patch}`, a structural diff against the last view it sent (`src/view-patch.ts`); one-shot flags such as `reset` and `flipAck` travel beside either. A client that cannot apply a patch closes the socket and reconnects for a fresh view. The lobby requests `view=lobby` to receive seat and start information. Legacy game sockets still receive whole snapshots.

## Bots

On the Solo test screen, "Other seats: Bots play them" gives the other seats to bots. "Demo game"
(main menu, development only, like the Bot lab) gives every seat to bots, and the host watches the
cards of whichever bot is deciding. Both screens set the number of players and the pause between bot moves; the settings
of each bot are in a second panel beside the main one.

For a trained opponent, set **Player** to **Captain · trained bot**. Its weights ship with the web
client. Captain plans voyages, chooses between hospitality, diplomacy and sacking, and issues or
answers challenges under the simple trial rules. The room checks every move. The
[training and evaluation guide](rl/CAPTAIN.md) covers reproducible games and tournaments.

Bot settings are in `src/bot-config.ts`. A difficulty slider applies a preset, and each feature
(pathing, cargo management, theme cards, Helen memory) has its own level. Each feature has
levels 0 to 2, in its own module: `src/bot-pathing.ts`, `bot-cargo.ts`, `bot-themes.ts` and
`bot-helen.ts`. A Helen-memory bot remembers only what its seat was shown, in `seat.botMemory`. A bot seat has
`bot: true` and `botConfig` in the lobby. The server plays it: `src/bot.ts` lists candidate actions
for the seat in order of preference, and the server sends each one through the normal message
handler until one changes the room. So bots obey the same rules checks as people. Level 0 is
deterministic: sail toward the nearest unvisited palace, accept hospitality, pass every response
window, keep the first seven theme cards, and never play theme cards. `STORMY_BOT_DELAY` (ms,
default 600) sets the pause between bot moves when the room does not set one.

Demo games need `STORMY_DEV_TOOLS` on the server too. The Bot lab (main menu, development only) runs many all-bot games and compares fame, gifts,
alliances, palaces visited, damage, shipwrecks and Helen per seat. Vite leaves its button out of
production builds, and the server serves `/api/dev/bot-lab` only when `STORMY_DEV_TOOLS` is set
(`bun run dev` sets it). The lab plays games in parallel worker processes (`scripts/bot-sim.js --serve`), one for each core less one;
`STORMY_SIM_SLOTS` sets the limit for simulations started from the shell.
Each result keeps its seed, so a game can be played again.

**Bot runs** labels Captain as Evolutionary. Choose [Evolutionary-Diplomacy](rl/CAPTAIN.md#evolutionary-diplomacy)
for a variant trained to favor palace alliances. Other trained networks appear as PPO.
Hover over a model for its saved name or a game number for its replay seed.
The run totals cover completed games. Sacked counts palace markers at game end.
Themes played counts accepted plays including responses and excludes discards.
In hand counts remaining theme cards. Switch the game table between Palaces & themes,
Exits, Ship & alliances and Trade & spending to compare individual games.

**Trade & spending** totals cover completed games. Offers sent counts proposals.
Accepted credits each completed swap once to the accepting hero. Transfers are
moves between a hero’s own palaces. Oracle buys counts theme cards purchased.
Paid rolls counts diplomacy rolls that consumed gifts. With ally gifts is the
subset using palace goods. The individual game table adds Oracle buys and paid
rolls in the Payments column. Older runs show dashes for missing data.

**Fame by model** groups completed seat results by network or built-in difficulty.
Each colored segment shows a source’s share of the model’s total fame. Hover for
percentages. The numbers are mean points per seat, with 25 fame for each trial token held from another hero. A hero’s own tokens score zero.
Exit multipliers are attributed to the original sources. Older runs lack these details.

The leaderboard shows **Chose exit** and **Left map** for every bot. The leaderboard gives
percentages for completed games with recorded values. Hover over a percentage for the
counts. In the Exits view, the first column after fame records whether the bot ever chose a route to an
exit and the second records whether its ship left. A storm can interrupt a chosen route.
Earlier results still show outcomes. A dash marks an unavailable value or an unfinished
game. Select a result in **Past runs** to reopen it with a link such as `?lab=runs&job=28`.

**Training** shows exit rates for [Captain generations](rl/CAPTAIN.md) and for
[PPO updates](rl/README.md). The PPO controls start and continue network training.

### Headless games

`room-engine.ts` holds the room rules: `processAction` checks one action from a seat and applies it.
The server and `sim.ts` both call it; the server adds sockets, saves, views and timers. `SimGame`
(`sim.ts`) plays a game with no server: bots choose moves as on the server, and the storm sweeps and
docked Voyage card burns that the server runs on timers run as steps. It sets a seeded random source
(`withRandom` in `src/random.ts`), so the same seed and bot settings play the same game. `act(seat, action)`
sends one action, `step()` makes one move, and `run()` plays to the end.

To run one all-bot game from the shell: `node --import tsx scripts/bot-sim.js [--players N] [--seconds S] [--seed N] [--dump FILE] [--config JSON] [--json]`.
A game takes about 0.15 s with difficulty 1 bots and 0.5 s with difficulty 5 bots. A stall writes the room to
`stormy-stalls/` in the temporary directory. `--serve` plays many games in one process: the Bot lab's workers use it.
`node --import tsx scripts/sim-bench.js [games] [difficulty 0-4] [first seed]` measures the speed.

For an agent that is not one of the bots, `SimGame` has `choices()` (each seat with a decision and its legal
actions), `legalActions(seat)`, `observe(seat)` (the view the server sends that seat, with other hands and hidden Helens
left out), `act(seat, action)` and `settle()` (runs the automatic steps). `src/legal-actions.ts` lists candidate
actions with their parameters; `legalActions` tries each on a copy of the room and keeps those the rules accept, so the
game does not change. Payments and cargo layouts are sampled (none, each gift, each pair, and the bots' choices), not
listed in full. `autoCargo: true` lets the level 3 cargo planner arrange every hero's cargo and leaves cargo moves out
of the lists; `choices({skipForced: true})` plays a seat's only legal action at once. With both, a game has about
500 decisions and takes about 0.9 s; 8 processes play about 8 games a second on an M5 Pro.
`node scripts/agent-bench.js [games] [first seed]` measures this with a random agent. Node runs the TypeScript
itself (`node scripts/…`); the `tsx` loader also works but is slower.
`SimGame.fromRoom(room, seed)` continues from a saved room.

`node --import tsx scripts/sim-fuzz.js [games] [first seed] [--steps N] [--json]` plays games with random legal actions
and reports engine errors, legal actions that were then rejected, dead ends, rejected actions that changed the room
anyway, hands shown to other seats, and the action types it used. It saves a dead end's room in `stormy-fuzz/` in the
temporary directory.
