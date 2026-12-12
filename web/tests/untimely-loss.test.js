import { test } from 'node:test';
import assert from 'node:assert/strict';
import gifts from '../gifts.json' with {type:'json'};
import { playThemeCard, playUntimelyLoss } from '../src/theme-cards.ts';
import { untimelyLossGift, displayedShipCargo, nextLightGiftId } from '../src/ship-slots.ts';
import { isThemeImplemented } from '../src/theme-implementation.ts';
const card='/cards/theme/048-untimely-loss.webp';
const gift=(id, slot)=>({...gifts[0],id,slot,faceUp:true});

function room() {
  const stack={...gift('stack','gift-3'),components:[{...gifts[0]},{...gifts[0]}]};
  return {
    decks:{theme:{draw:[],discard:[]},gifts:{draw:[],discard:[]}},
    game:{phase:'hospitality',encounterStep:'helen',activePlayer:'blue',helens:[],players:{
      blue:{themeHand:[card],cargo:[gift('own','gift-2')]},
      red:{themeHand:[],cargo:[gift('light-a','gift-1'),gift('light-b','gift-1'),stack,{id:'damage',kind:'damage',slot:'gift-4'},{id:'expert',kind:'expert',slot:'gift-5'},gift('staged',null)]},
    }},
  };
}

test('Untimely Loss returns a selected gift from another ship to the Gift Pool', () => {
  assert.ok(isThemeImplemented(card));
  const r=room();
  assert.equal(playThemeCard(r,'blue',card),false,'the card requires a selected gift');
  assert.ok(playUntimelyLoss(r,'blue',card,'red','light-b'));
  assert.deepEqual(r.game.players.red.cargo.map(g=>g.id),['light-a','stack','damage','expert','staged']);
  assert.equal(r.decks.gifts.discard.length,1); assert.equal(r.decks.gifts.discard[0].id,undefined); assert.equal(r.decks.gifts.discard[0].slot,undefined);
  assert.deepEqual(r.game.players.blue.themeHand,[]); assert.deepEqual(r.decks.theme.discard,[card]);
});

test('Untimely Loss takes one gift from a stack and works on the player’s own ship', () => {
  const r=room();
  assert.ok(playUntimelyLoss(r,'blue',card,'red','stack'));
  const stack=r.game.players.red.cargo.find(g=>g.id==='stack');
  assert.equal(stack.slot,'gift-3'); assert.equal(stack.components,undefined); assert.equal(r.decks.gifts.discard.length,1);
  const own=room();
  assert.ok(playUntimelyLoss(own,'blue',card,'blue','own')); assert.deepEqual(own.game.players.blue.cargo,[]);
});

test('Untimely Loss rejects tokens, unloaded gifts, other players, and other timings', () => {
  for (const id of ['damage','expert','staged','missing']) assert.equal(playUntimelyLoss(room(),'blue',card,'red',id),false,id);
  assert.equal(playUntimelyLoss(room(),'red',card,'blue','own'),false);
  for (const change of [{phase:'voyage'},{encounterStep:'arrival'},{encounterStep:'oracle'},{helenLook:{}}]) {
    const r=room(); Object.assign(r.game,change);
    assert.equal(playUntimelyLoss(r,'blue',card,'red','light-a'),false,JSON.stringify(change));
  }
  const r=room(); r.game.players.blue.themeHand=[];
  assert.equal(playUntimelyLoss(r,'blue',card,'red','light-a'),false);
});

test('light gifts on any ship can be cycled and Untimely Loss accepts only loaded gifts', () => {
  const cargo=room().game.players.red.cargo;
  assert.deepEqual(displayedShipCargo(cargo,null).filter(g=>g.slot==='gift-1').map(g=>g.id),['light-a']);
  assert.equal(nextLightGiftId(cargo,'light-a'),'light-b'); assert.equal(nextLightGiftId(cargo,'light-b'),'light-a');
  assert.deepEqual(cargo.filter(untimelyLossGift).map(g=>g.id),['light-a','light-b','stack']);
});
