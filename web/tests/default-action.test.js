import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activateDefaultAction } from '../src/default-action.ts';

function fixture({buttons = 1, disabled = false, focusedControl = false, focusVisible = true, textField = false, modal = false, key = ' ', repeat = false} = {}) {
  let clicks = 0, prevented = 0;
  const button = {getClientRects: () => [1], matches: () => disabled, click: () => clicks++};
  const root = {querySelector: () => modal, querySelectorAll: () => Array(buttons).fill(button)};
  const event = {key, repeat, target: {closest: (selector) => selector.startsWith('input') ? textField : focusedControl ? {matches: () => focusVisible} : null}, preventDefault: () => prevented++};
  return {root, event, counts: () => [clicks, prevented]};
}

test('space activates the single enabled primary action', () => {
  const f = fixture();
  assert.equal(activateDefaultAction(f.event, f.root), true);
  assert.deepEqual(f.counts(), [1, 1]);
});

test('space leaves focused controls, modals, disabled or ambiguous actions alone', () => {
  for (const options of [{buttons:0}, {buttons:2}, {disabled:true}, {focusedControl:true}, {textField:true}, {modal:true}, {key:'Enter'}, {repeat:true}]) {
    const f = fixture(options);
    assert.equal(activateDefaultAction(f.event, f.root), false);
    assert.deepEqual(f.counts(), [0, 0]);
  }
});

test('space still activates the primary action when a button only has mouse focus', () => {
  const f = fixture({focusedControl:true, focusVisible:false});
  assert.equal(activateDefaultAction(f.event, f.root), true);
  assert.deepEqual(f.counts(), [1, 1]);
});

test('R activates only an eligible visible Divine Power reroll', async () => {
  const { activateReroll } = await import('../src/default-action.ts');
  for (const options of [{}, {key:'R'}]) {
    const f = fixture(options);
    assert.equal(activateReroll({...f.event, key: options.key || 'r'}, f.root), true);
    assert.deepEqual(f.counts(), [1, 1]);
  }
  for (const options of [{buttons:0}, {buttons:2}, {textField:true}, {modal:true}, {key:'x'}, {repeat:true}]) {
    const f = fixture(options);
    assert.equal(activateReroll({...f.event, key: options.key || 'r'}, f.root), false);
    assert.deepEqual(f.counts(), [0, 0]);
  }
});
