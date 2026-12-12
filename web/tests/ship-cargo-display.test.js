import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayedShipCargo, nextLightGiftId } from '../src/ship-slots.ts';

test('light cargo displays one gift, cycles in order, and wraps without moving cargo', () => {
  const cargo=[{id:'a',slot:'gift-1'},{id:'heavy',slot:'gift-3'},{id:'b',slot:'gift-1'},{id:'c',slot:'gift-1'},{id:'staged',slot:null}];
  const original=structuredClone(cargo);
  assert.deepEqual(displayedShipCargo(cargo).map(g=>g.id),['a','heavy']);
  let id='a';
  for (const expected of ['b','c','a']) {
    id=nextLightGiftId(cargo,id);
    assert.equal(id,expected);
    assert.equal(displayedShipCargo(cargo,id).filter(g=>g.slot==='gift-1')[0].id,expected);
  }
  assert.deepEqual(cargo,original);
});

test('display recovers when the visible gift is moved, spent, or merged', () => {
  const cargo=[{id:'remaining',slot:'gift-1'},{id:'heavy',slot:'gift-3'}];
  assert.deepEqual(displayedShipCargo(cargo,'removed').map(g=>g.id),['remaining','heavy']);
  assert.equal(nextLightGiftId(cargo,'removed'),'remaining');
  assert.equal(nextLightGiftId([],'removed'),null);
  assert.deepEqual(displayedShipCargo([],null),[]);
});
