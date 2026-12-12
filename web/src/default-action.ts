/** Space activates the one visible primary gameplay action unless a control has keyboard focus. */
export function activateDefaultAction(event: KeyboardEvent, root: Document = document): boolean {
  if (event.key !== ' ' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
  // An optional choice like Play Night Attack switches space off so it never skips past the choice.
  if (root.querySelector('dialog[open], .end-screen, [data-no-default-action]')) return false;
  const target = event.target as Element | null;
  if (typeof target?.closest === 'function' && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  // A control focused by a mouse click (e.g. Load all) keeps focus without showing it; only defer to keyboard-focused controls.
  const control = typeof target?.closest === 'function' ? target.closest('button, a, [role="button"]') : null;
  if (control && (typeof control.matches !== 'function' || control.matches(':focus-visible'))) return false;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.gameplay-actions button.progress-cue:not(.theme-cancel):not(.auto-load-gifts):not(.unload-gifts), button[data-default-action]')].filter(button => button.getClientRects().length > 0);
  if (buttons.length !== 1 || buttons[0].matches(':disabled')) return false;
  event.preventDefault();
  buttons[0].click();
  return true;
}

/** R rerolls the currently visible, eligible Divine Power roll. */
export function activateReroll(event: KeyboardEvent, root: Document = document): boolean {
  if (event.key.toLowerCase() !== 'r' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
  if (root.querySelector('dialog[open], .end-screen')) return false;
  const target = event.target as Element | null;
  if (typeof target?.closest === 'function' && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.gameplay-area [data-reroll-action]:not(:disabled):not([inert] *)')].filter(button => button.getClientRects().length > 0);
  if (buttons.length !== 1) return false;
  event.preventDefault();
  buttons[0].click();
  return true;
}
