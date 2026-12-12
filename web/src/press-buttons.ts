/** Activate ordinary buttons on pointer press while retaining native keyboard clicks. */
export function installPressButtons(root: Document = document) {
  const pending = new Map<number, HTMLButtonElement>();
  const synthetic = new WeakSet<Event>();

  function onPointerDown(event: PointerEvent) {
    pending.delete(event.pointerId);
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!(button instanceof HTMLButtonElement) || button.matches(':disabled') || button.hasAttribute('data-press-ignore')) return;

    pending.set(event.pointerId, button);
    const click = new MouseEvent('click', {
      bubbles: true, cancelable: true, composed: true, detail: 1,
      view: event.view, screenX: event.screenX, screenY: event.screenY,
      clientX: event.clientX, clientY: event.clientY,
      ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey,
      button: 0,
    });
    synthetic.add(click);
    button.dispatchEvent(click);
  }

  function onClick(event: MouseEvent) {
    if (synthetic.has(event) || event.detail === 0) return;
    const pointerId = (event as PointerEvent).pointerId;
    // Older browsers may expose click as a MouseEvent without a pointerId.
    const id = typeof pointerId === 'number' ? pointerId : pending.keys().next().value;
    const button = id === undefined ? undefined : pending.get(id);
    if (id !== undefined) pending.delete(id);
    if (button && (event.target === button || (event.target instanceof Node && button.contains(event.target)))) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function onPointerCancel(event: PointerEvent) { pending.delete(event.pointerId); }
  root.addEventListener('pointerdown', onPointerDown, true);
  root.addEventListener('click', onClick, true);
  root.addEventListener('pointercancel', onPointerCancel, true);
  return () => {
    root.removeEventListener('pointerdown', onPointerDown, true);
    root.removeEventListener('click', onClick, true);
    root.removeEventListener('pointercancel', onPointerCancel, true);
    pending.clear();
  };
}
