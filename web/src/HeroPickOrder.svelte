<script>
  import { pips } from './dice-pips';
  import { heroes } from './heroes.ts';
  import { currentPicker } from './hero-selection.ts';
  // The 2d6 differential roll of each seat and the resulting pick order, shown in the gameplay box. Tied rolls are not shown.
  // A waiting seat's row is black with the maze cue. `preview` gives the `previewSeat` row a hovered hero's color,
  // still with the cue; a locked-in hero makes the row solid.
  let { selection, seats = [], mine = -1, solo = false, preview = '', previewSeat = -1 } = $props();
  let picker = $derived(currentPicker(selection));
  const heroByColor = (color) => heroes.find(hero => hero.color === color);
</script>
<ol class="pick-order" aria-label="Pick order">
  {#each selection.order as seat, index (seat)}
    {@const picked = heroByColor(selection.picks[seat])}
    {@const roll = selection.rounds.map(round => round.find(entry => entry.seat === seat)).filter(Boolean).at(-1)}
    {@const shown = picked || (seat === previewSeat ? heroByColor(preview) : null)}
    <li class:phase-progress-cue={!picked} style:background={shown ? `var(--${shown.key}-action, var(--${shown.key}-dark))` : null} title={picked ? `${seats[seat]?.name}: ${picked.name}` : undefined} aria-label={`${index + 1}. ${seats[seat]?.name}${picked ? `, ${picked.name}` : ''}`}>
      <span class="place">{index + 1}</span>
      <span class="who">{seats[seat]?.name}{seat === mine && !solo ? ' (you)' : ''}{picked ? ` | ${picked.name}` : ''}</span>
      {#if roll}
        <span class="roll" aria-label={`Roll: ${roll.dice[0]} and ${roll.dice[1]}, differential ${roll.difference}`}>
          {#each roll.dice as die}<span class="die" aria-hidden="true">{#each Array(9) as _, pip}<span class:visible={pips[die].includes(pip)}></span>{/each}</span>{/each}
          <b>{roll.difference}</b>
        </span>
      {/if}
    </li>
  {/each}
</ol>
<style>
  .pick-order{display:grid;gap:6px;margin:0 0 12px;padding:0;list-style:none;font:16px Georgia,serif;color:#fff}
  /* Rows match the height of the buttons below the gameplay box. */
  .pick-order li{box-sizing:border-box;display:flex;align-items:center;gap:8px;height:38px;padding:0 12px;background:#000;white-space:nowrap;transition:background-color .12s ease}
  .place{flex:none;width:1.2em;font-weight:bold}
  .who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
  .roll{flex:none;display:inline-flex;align-items:center;gap:3px}
  .roll b{min-width:.9em;text-align:center;font:bold 15px Arial,sans-serif}
  .die{box-sizing:border-box;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:1px;width:22px;height:22px;padding:3px;background:#f9f3e4;border:1px solid #b5a98f;border-radius:4px;box-shadow:inset 0 -2px #cbbca1}
  .die span{border-radius:50%}.die .visible{background:#27231f}
  @media (prefers-reduced-motion:reduce){.pick-order li{transition:none}}
</style>
