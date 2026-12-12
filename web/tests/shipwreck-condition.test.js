import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasShipwreckDamage } from '../src/damage-rules.ts';

const damage = (slot, weight = 'heavy') => ({kind:'damage', slot, faceUp:true, weights:{front:weight,back:weight}});
test('only heavy damage in each of the three middle slots causes a shipwreck', () => {
  const middle = [4,5,6].map(n => damage(`gift-${n}`));
  assert.equal(hasShipwreckDamage(middle), true);
  assert.equal(hasShipwreckDamage([middle[0], middle[1], damage(null), damage('gift-3'), damage('gift-7')]), false);
  assert.equal(hasShipwreckDamage([middle[0], middle[1], damage('gift-6','medium')]), false);
  assert.equal(hasShipwreckDamage([middle[0], middle[1], {...middle[2],kind:'gift'}]), false);
});
