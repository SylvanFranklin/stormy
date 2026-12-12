import test from 'node:test';
import assert from 'node:assert/strict';
import { installPressButtons } from '../src/press-buttons.ts';

class FakeNode {}
class FakeElement extends FakeNode {
  closest() { return this.button || this; }
}
class FakeButton extends FakeElement {
  constructor(root, { disabled = false, ignored = false } = {}) {
    super(); Object.assign(this, { root, disabled, ignored, activations: 0 });
  }
  matches() { return this.disabled; }
  hasAttribute() { return this.ignored; }
  contains(target) { return target.button === this; }
  focus() { this.focused = true; }
  dispatchEvent(event) { event.target = this; this.root.emit('click', event); if (!event.stopped) this.activations++; }
}
class FakeMouseEvent {
  constructor(type, options) { Object.assign(this, options, { type }); }
  preventDefault() { this.defaultPrevented = true; }
  stopImmediatePropagation() { this.stopped = true; }
}
Object.assign(globalThis, { Node: FakeNode, Element: FakeElement, HTMLButtonElement: FakeButton, MouseEvent: FakeMouseEvent });
function setup(options) {
  const listeners = new Map();
  const root = { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: (type) => listeners.delete(type), emit: (type, event) => listeners.get(type)?.(event) };
  const cleanup = installPressButtons(root);
  const button = new FakeButton(root, options);
  const press = (extra = {}) => root.emit('pointerdown', { target: button, pointerId: 1, isPrimary: true, button: 0, shiftKey: true, ...extra });
  const click = (extra = {}) => { const event = new FakeMouseEvent('click', { target: button, pointerId: 1, detail: 1, ...extra }); root.emit('click', event); if (!event.stopped) button.activations++; return event; };
  return { root, button, press, click, cleanup };
}

test('press activates once and suppresses the corresponding release click', () => {
  const { button, press, click } = setup();
  press(); assert.equal(button.activations, 1); assert.equal(button.focused, undefined);
  assert.equal(click().defaultPrevented, true); assert.equal(button.activations, 1);
  click({ detail: 0 }); assert.equal(button.activations, 2); // keyboard
});
test('draggable and disabled buttons keep their existing behavior', () => {
  for (const options of [{ ignored: true }, { disabled: true }]) {
    const { button, press, click } = setup(options);
    press(); assert.equal(button.activations, 0); assert.equal(click().stopped, undefined);
  }
});
test('ignores secondary presses and suppresses legacy mouse clicks without pointer IDs', () => {
  const { button, press, click } = setup();
  press({ button: 2 }); assert.equal(button.activations, 0);
  press(); assert.equal(click({ pointerId: undefined }).stopped, true);
  assert.equal(button.activations, 1);
});
