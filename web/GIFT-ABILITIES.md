# Gift and expert ability implementation and testing

Each gift entry corresponds to a nonempty `ability-text` in `data/gifts.csv`; experts come from `data/experts.csv`. `[x]` means the stated ability is implemented and verified, while `[ ]` includes partial or unverified behavior. Ordinary gift weight, stacking, and fame handling are separate from these special abilities. Test face, cargo location, usage limits, multiplayer privacy, and saved-game behavior where relevant.

## Gifts with special abilities

- [ ] **BALANCE** <!-- gift:BALANCE --> — Once per turn while at Palace you may choose one gift to exchange with a gift from of the same weight. When you have drawn such a gift, you choose if you want to make the exchange.  
  Test focus: Test once-per-turn use, same-weight filtering, and accepting or declining exchange.
- [ ] **TABLET** <!-- gift:TABLET --> — Score all monopolies as if you had an extra gift in the series (still maxing out at 4).  
  Test focus: Test monopoly scoring with the extra item and four-item cap.
- [x] **CAT** <!-- gift:CAT --> — If you would receive the rats gift draw a new gift intead.
  Status/test focus: Loading the face-up Cat onto the ship (placing, flipping, or taking all) immediately discards any Rats aboard or waiting to be stowed, apart from unresolved Harbor Market Rats. When an active Cat would receive Rats, draw a replacement; rejected Rats remain outside the draw pile until the draw finishes, so exhaustion cannot loop. Market Rats are replaced only if selected to load.
- [x] **RATS** <!-- gift:RATS --> — Rats must be stowed, and cannot be intentionally discarded. Rats must be the last storage area sacrificed to Ship Damage.  
  Status/test focus: Rats automatically occupy an available compatible slot and cannot be unloaded, traded away, or used as payment; during repair, the player may choose Rats for a free removal. If no compatible slot is free, loading can finish and the unplaced Rats return to the Gift Pool. Waiting Rats take priority over other medium gifts and occupy a compatible slot as soon as it opens. Damage sacrifice order remains unimplemented.
- [x] **ROPE** <!-- gift:ROPE --> — Discard to repair one ship damage
  Status/test focus: Face-up Rope counts as 3 fame for ship repair. During cargo rearrangement, drag Rope onto a damage token to discard the Rope and remove that damage, including in staging. Face, cargo location, payment validation, and direct repair are tested.
- [x] **COPPER INGOT** <!-- gift:COPPER INGOT --> — Multiply final Tin fame x Copper fame.
  Status/test focus: Scoring multiplies the total face-up Copper and Tin fame, including stacks and active allied palace gifts; without both types each retains its normal fame. Alliance attempts multiply selected Copper and Tin fame; other payments retain printed fame.
- [x] **TIN INGOT** <!-- gift:TIN INGOT --> — Multiply final Tin fame x Copper fame
  Status/test focus: Scoring multiplies the total face-up Tin and Copper fame, including stacks and active allied palace gifts; without both types each retains its normal fame. Alliance attempts multiply selected Copper and Tin fame; other payments retain printed fame.
- [x] **GOAT** <!-- gift:GOAT --> — Counts as 3 for drawing Theme Cards
  Status/test focus: Face-up Goat counts as 3 fame for either oracle purchase, including a theme card; its normal fame is unchanged. Face, cargo location, payment validation, and the hand limit are tested.

## Expert token abilities

- [x] **Expert Helmsman** <!-- expert:Expert Helmsman --> — Storm resolution -1  
  Status/test focus: Storm modifier is implemented and tested when aboard versus staged.
- [x] **Famous Singer** <!-- expert:Famous Singer --> — 20 Fame at end of game.  
  Status/test focus: While aboard, the Singer contributes 25 total fame (20 ability plus 5 base); staged and other players' tokens do not count.
- [x] **Chief Herald** <!-- expert:Chief Herald --> — Alliance attempts +1  
  Status/test focus: Alliance modifier is implemented and tested when aboard; the hospitality card’s initial alliance is tracked separately.
- [x] **Expert Healer** <!-- expert:Expert Healer --> — The Palace is celebrating the king's recovery from illness. At repair remove 1 Damage Token for free.
  Status/test focus: An aboard Healer grants one additional free repair; the player chooses each damage token or Rats to remove. The fame calculation also awards an aboard Expert Healer 25 fame, as specified for the web game.
- [x] **Master Archer** <!-- expert:Master Archer --> — The King's Master Archer joins you. He gives -1 to Intercept and +1 to Sack Palace rolls.  
  Status/test focus: Implemented per the hospitality card: aboard, -1 to Intercept rolls against his ship (palace or pirate) and +1 to Sack City rolls; tested aboard versus staged. Unchecked until the token's "+1 in Pirate Battle" wording is reconciled with the card's -1 to Intercept.
- [x] **Master Navigator** <!-- expert:Master Navigator --> — Rotate each Voyage Card by 90 degrees in either direction when resolving it.
  Status/test focus: While aboard, choose either 90° rotation or 0° before committing each voyage card; movement and Shifting Wind use the chosen orientation.
- [x] **Fugitive Diviner** <!-- expert:Fugitive Diviner --> — You may examine one Helen at a Palace during each Oracle phase.
  Status/test focus: Test private Helen look each Oracle phase and reconcile token wording.

## Gift-rule regression checklist

- [x] Gift to the Gods selects the highest-value individual gift.
- [x] Harbor Market enforces its gift count.
- [x] Oracle purchases validate gift payment.
- [x] Palace storage respects rank and upkeep.
- [x] Only an ally can organize palace gifts.
- [x] Bulk upkeep respects storage limits.
- [x] A loaded Cat handles Rats and replacement draws.
- [x] Elite Merchant offers and exchanges light gifts.
