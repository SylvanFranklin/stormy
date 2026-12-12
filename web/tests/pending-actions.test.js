import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcilePendingActions } from '../src/pending-actions.ts';

test('gift acknowledgements clear only confirmed gifts even without a pending Helen swap', () => {
  const gifts=[{sequence:1},{sequence:2},{sequence:3}];
  assert.deepEqual(reconcilePendingActions({flipAck:2},gifts,null),{gifts:[{sequence:3}],swap:null});
  assert.deepEqual(reconcilePendingActions({},gifts,null),{gifts,swap:null});
});

test('gift and Helen acknowledgements are independent and reset clears both', () => {
  const gifts=[{sequence:1},{sequence:2}], swap={sequence:4};
  assert.deepEqual(reconcilePendingActions({flipAck:1},gifts,swap),{gifts:[{sequence:2}],swap});
  assert.deepEqual(reconcilePendingActions({swapAck:4},gifts,swap),{gifts,swap:null});
  assert.deepEqual(reconcilePendingActions({flipAck:2,swapAck:4},gifts,swap),{gifts:[],swap:null});
  assert.deepEqual(reconcilePendingActions({reset:true},gifts,swap),{gifts:[],swap:null});
});
