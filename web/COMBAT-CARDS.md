# Combat card implementation status

These cards apply only to advanced trial combat, a host setting that is off by default. Without it, trial combat is simple: each hero rolls a 2d6 differential in the gameplay box, plus 1 for each weapon and each armor loaded aboard; dice Theme cards (Will of Zeus, Divine Patroness, Kothar, Kinyras) can change either hero's dice until both heroes confirm, and the higher total wins (equal totals are a draw). The loser gives the winner a fame token, and the winner can take gifts and Helen with the usual spoils step. Code: `web/src/trial-simple.ts`.

Each row is a trial combat card in `web/cards.json` (`combat`), with its text from `data/combat-cards.csv`. Checked means every listed effect works in web trial combat; unchecked cards can still be played (clicked and confirmed, dragged into the player's box, or double-clicked) but do nothing yet. Card effects live in `web/src/trial-cards.ts`; keep this checklist and that file's `trialCardEffects` in sync.

Every card is played before the roll in the current flow. Post-roll cards resolve automatically once the dice land, using the rolled values. Effects that change a die's value show a badge over that die with the new value.

- [x] **Cheap Shot** (`cheap-shot`, blue) — Inflict 1 hit point before rolling. *Post-roll.* Deals damage before the roll; a defeating hit ends the duel.
- [x] **Disarm** (`disarm`, blue) — Your oponent discards spear or sword die (if in use) and skips attack. *Pre-roll, your initiative.* Skips the opponent’s attack and discards their spear or sword if in use.
- [x] **Epic Taunt** (`epic-taunt`, blue) — You may reroll your opponent’s die; the reroll stands. *Post-roll.* Rerolls the opponent’s attack die and keeps the reroll automatically.
- [ ] **Divine Mist** (`divine-mist`, blue) — Duel ends at current hit points, and your opponent gets the contents of your ship including any Helen. *Pre-roll, your initiative.* Ends the duel at current hit points; transferring ship contents and Helen is not supported.
- [x] **Deflect** (`deflect`, blue) — Exchange defense values with your opponent. *Post-roll.* Exchanges the final defense values.
- [x] **First Strike** (`first-strike`, blue) — Exchange attack values with your opponent. *Post-roll.* Exchanges the final attack values.
- [x] **Compare Lineage** (`compare-lineage`, blue) — Duel ends at current hit points. Each combatant may take one gift from opponent. *Pre-roll, your initiative.* Ends the duel at current hit points; then each combatant may take one loaded gift from the other, or take none.
- [x] **New Weapon** (`new-weapon`, blue) — Restore spear or sword die. *Pre-roll.* Restores the spear automatically and requires a broken spear.
- [x] **Sweat Blinded** (`sweat-blinded`, blue) — Subtract 2 from opponent’s attack. *Pre-roll.* Reduces the opponent’s attack by 2.
- [x] **Vicious Thrust** (`vicious-thrust`, blue) — Add 1 to your spear die. *Post-roll.* Adds 1 while using the spear die.
- [x] **Savage Slash** (`savage-slash`, blue) — Add 2 to your sword die. *Post-roll.* Adds 2 while using the sword die.
- [x] **Knife in Ribs** (`knife-in-ribs`, blue) — Add 3 to your knife die. *Post-roll.* Adds 3 on a knife face of the knife/fist die.
- [ ] **Bloodlust** (`bloodlust`, unknown) — Card text is not in `data/combat-cards.csv`. No card text is available.
- [x] **Time Out** (`time-out`, blue) — Both players restore all dice and recover one hit point each. Start new round. *Pre-roll, your initiative.* Restores all dice and one hit point each, then starts the next round without rolling.
- [x] **Stunned** (`stunned`, blue) — Opponent rolls defense twice; you choose which to use. *Pre-roll.* Automatically chooses the lower defense roll.
- [x] **Knockout Blow** (`crushing-blow`, blue) — Add 1 to your fist die and ignore opponent's defense value. *Pre-Roll, opponent's initiatve.* On a fist face, adds 1 and ignores the opponent’s defense; initiative is not tracked.
- [x] **Boastful Prayer** (`boastful-prayer`, red) — Skip your attack, and ignore a broken result on your defense. Next turn add 2 to your attack or defense. *Pre-roll.* Skips attack, protects defense from breaking, and automatically adds 2 to attack next round.
- [x] **Hurl Spear** (`hurl-spear`, red) — Add 2 to your spear die. *Pre-roll.* Only playable while the spear is the attack die in use; the rolled spear shows a red "Thrown" badge with its new value.
- [x] **All-out Defense** (`all-out-defense`, red) — Add 3 to any shield die (printed card; `data/combat-cards.csv` still has the older "+2 defense, −2 attack, return to hand" text). Only playable while the shield is the defense die in use; adds 3 to it after the roll.
- [x] **Rock** (`huge-rock`, blue) — Add 2 to your attack but do not roll defense; opponent rolls defense only. *Pre-roll, your initiative.* Adds 2 attack and skips your defense and the opponent’s attack; initiative is not tracked.
- [x] **Truce Broken** (`truce-broken`, blue) — Duel ends at current Hit Points. *Pre-roll, your initiative.* Ends the duel at current hit points without rolling.
- [x] **Bulwark of the Achaeans** (`bulwark-of-the-achaeans`, blue) — Subtract 1 from opponent’s attack until you take damage, then discard this card. *Pre-roll.* Reduces the opponent’s attack by 1 until its owner takes damage.
- [x] **Zeus’ Balance** (`zeus-balance`, blue) — Set both players' hit points to their current average, rounding up. *Pre-roll.* Sets both hit point totals to their average rounded up before rolling.
- [x] **Greaves** (`greaves`, blue) — Add 1 to your defense and / or ignore a broken result. *Post-roll.* Adds 1 defense and prevents a broken defense die.
- [x] **Boulder** (`massive-boulder`, blue) — Add 3 to your attack, do not roll defense; opponent rolls defense only. *Pre-roll, your initiative.* Adds 3 attack and skips your defense and the opponent’s attack; initiative is not tracked.
- [x] **Divine Aid** (`divine-aid`, blue) — Restore 1 hit point or add / subtract 1 from any roll. *Anytime.* Automatically restores one hit point, up to 5.
- [x] **Nightfall** (`nightfall-draw`, blue) — If each player has lost at least 3 attack and/or defense dice, duel ends at current hit points.  *Pre-roll, your initiative.* Ends the duel without rolling when each player has lost at least three dice.
- [x] **Lion’s Fury** (`lion-s-fury`, blue) — Roll attack thrice each round and choose which to use. Discard after scoring damage. *Pre-roll.* Automatically uses the best of three attack rolls each round until its owner deals damage.
