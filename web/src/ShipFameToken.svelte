<script>
  import { heroNames } from './heroes.ts';
  // The fame tokens a hero holds, stacked on the emblem space of their ship sheet (typst/outputs/ship.typ).
  // The token art is the same size as the printed emblem, so it covers it exactly. Tokens of one hero form
  // one pile. The expanded ship (interactive) shows a count on a pile, and a click there brings the next pile to the top.
  let { color, tokens = [], interactive = false } = $props();
  // The hero's own pile first, then each other hero's in the order they were won.
  let piles = $derived([...new Set([...tokens.filter(token => token === color), ...tokens])].map(hero => ({hero, count: tokens.filter(token => token === hero).length})));
  let top = $state(0);
  let pile = $derived(piles[top % Math.max(1, piles.length)]);
  let label = $derived(piles.map(item => `${item.count} ${heroNames[item.hero] || item.hero}`).join(', '));
</script>
{#snippet face()}
  <img src={`/assets/tokens/fame-${pile.hero === 'orange' ? 'yellow' : pile.hero}.webp`} alt="" draggable="false">
  {#if pile.count > 1 && interactive}<span class="count">{pile.count}×</span>{/if}
{/snippet}
{#if pile && interactive && piles.length > 1}
  <button type="button" class="ship-fame-token" title="Click to show the next fame tokens" aria-label={`Fame tokens: ${label}. Showing ${heroNames[pile.hero] || pile.hero}; show the next.`} onclick={(event) => { event.stopPropagation(); top = (top + 1) % piles.length; }}>{@render face()}</button>
{:else if pile}
  <span class="ship-fame-token" role="img" aria-label={`Fame tokens: ${label}`}>{@render face()}</span>
{/if}
<style>
  /* Centre and width of the emblem on the 1260 × 960 sheet: (579.5, 256.5) and 150 px. */
  .ship-fame-token{position:absolute;left:45.99%;top:26.72%;width:11.905%;transform:translate(-50%,-50%);pointer-events:none;container-type:inline-size;line-height:0;padding:0;border:0;background:transparent}
  button.ship-fame-token{pointer-events:auto;cursor:pointer;z-index:1}
  button.ship-fame-token:focus-visible{outline:2px solid #e99d22;outline-offset:2px;border-radius:50%}
  .ship-fame-token img{display:block;width:100%;height:auto}
  /* The count looks like the fame bubble of a ship (.ship-fame) and overlaps the corner of the token. */
  .count{position:absolute;right:2%;top:2%;display:grid;place-items:center;width:2.2em;height:2.2em;box-sizing:border-box;border-radius:50%;background:var(--fame-color);color:#fff;font:700 clamp(6px,14cqw,18px)/1 Arial,sans-serif;white-space:nowrap}
</style>
