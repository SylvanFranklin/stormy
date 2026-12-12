<script>
  import { pips } from './dice-pips';
  // Each modifier is { label, value }; the callback receives a snapshot of the roll.
  let { modifiers = [], onroll = null, result = null, disabled = false, adminMode = false, onadjust = null, showRollButton = true, showPending = false, rollLabel = 'Roll 2d6', baseLabel = 'Base differential', onselectdie = null } = $props();
  let localRoll = $state(null);
  let roll = $derived(onroll ? result : localRoll);
  let pendingNet = $derived(modifiers.reduce((sum, modifier) => sum + modifier.value, 0));
  let total = $derived(roll ? (roll.total ?? roll.difference + (roll.modifiers || []).reduce((sum, modifier) => sum + modifier.value, 0)) : 0);
  function adjustDie(index) {
    if (onadjust) { onadjust(index); return; }
    if (onroll || !localRoll) return;
    const dice = [...localRoll.dice]; dice[index] = dice[index] % 6 + 1;
    const difference = Math.abs(dice[0] - dice[1]);
    localRoll = {...localRoll, dice, difference, total: difference + localRoll.modifiers.reduce((sum, modifier) => sum + modifier.value, 0)};
  }
  function rollDice() {
    if (onroll) { onroll(); return; }
    const dice = [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    const applied = modifiers.map(({label, value}) => ({label, value}));
    const difference = Math.abs(dice[0] - dice[1]);
    localRoll = {dice, difference, modifiers: applied, total: difference + applied.reduce((sum, modifier) => sum + modifier.value, 0)};
  }
</script>
<div class="roller">
      <div class="dice" aria-label={roll ? `Dice rolled ${roll.dice[0]} and ${roll.dice[1]}` : 'Two dice waiting to be rolled'}>
        {#each roll?.dice || [null, null] as die, dieIndex}
          {#if die == null}<span class="die unknown" aria-hidden="true">?</span>
          {:else}
          {#if onselectdie || (adminMode && (onadjust || !onroll))}<button type="button" class="die" class:selectable={!!onselectdie} {disabled} onclick={() => onselectdie ? onselectdie(dieIndex) : adjustDie(dieIndex)} aria-label={onselectdie ? `Apply card to die ${dieIndex + 1}: ${die}` : `Die ${dieIndex + 1}: ${die}. Click to increment, wrapping after six.`}>{#if pips[die]}{#each Array(9) as _, index}<span class:visible={pips[die].includes(index)}></span>{/each}{:else}<span class="die-number">{die}</span>{/if}</button>
          {:else}<span class="die" aria-hidden="true">{#if pips[die]}{#each Array(9) as _, index}<span class:visible={pips[die].includes(index)}></span>{/each}{:else}<span class="die-number">{die}</span>{/if}</span>{/if}
          {/if}
        {/each}
      </div>
  {#if showRollButton && !roll}<button class="roll-button" onclick={rollDice} {disabled}>{rollLabel}</button>{/if}
  {#if roll && adminMode && onroll && !onselectdie}<button type="button" class="reroll-button" data-reroll-action tabindex="-1" aria-hidden="true" onclick={rollDice} {disabled}>Reroll dice (R)</button>{/if}
  {#if !roll && showPending && modifiers.length}
      <dl class="calculation pending" aria-label="Bonuses for this roll">
        <div><dt>{baseLabel}</dt><dd>?</dd></div>
        {#each modifiers as modifier}
          <div><dt>{modifier.label}</dt><dd>{modifier.value >= 0 ? '+' : ''}{modifier.value}</dd></div>
        {/each}
        <div class="total"><dt>{modifiers.some(modifier => modifier.value < 0) ? 'Modifiers' : 'Bonuses'}</dt><dd>{pendingNet >= 0 ? '+' : ''}{pendingNet}</dd></div>
      </dl>
  {/if}
  {#if roll}
      <dl class="calculation" aria-live="polite">
        <div><dt>{baseLabel}</dt><dd>{roll.difference}</dd></div>
        {#each roll.modifiers || [] as modifier}
          <div><dt>{modifier.label}</dt><dd>{modifier.value >= 0 ? '+' : ''}{modifier.value}</dd></div>
        {/each}
        <div class="total"><dt>Total</dt><dd>{total}</dd></div>
      </dl>
  {/if}
</div>
<style>
.roller{display:grid;gap:14px}.roll-button{width:100%;padding:10px;border:1px solid var(--interaction-color, var(--season-color, #001f3f));background:var(--interaction-color, var(--season-color, #001f3f));color:var(--interaction-ink, var(--season-ink, #fff3e1));font:inherit;font-size:18px;cursor:pointer}.roll-button:focus-visible{outline:2px solid #e99d22;outline-offset:3px}.reroll-button{position:absolute;width:1px;height:1px;padding:0;border:0;clip-path:inset(50%);overflow:hidden;white-space:nowrap}.dice{display:flex;justify-content:center;gap:14px}.die{box-sizing:border-box;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:3px;width:48px;height:48px;padding:7px;background:#f9f3e4;border:1px solid #b5a98f;border-radius:6px;box-shadow:inset 0 -3px #cbbca1}.dice button.die{width:48px;height:48px;padding:7px;background:#f9f3e4;border:1px solid #b5a98f;cursor:pointer}.dice button.die.selectable:not(:disabled){outline:3px solid #e99d22;outline-offset:3px}.dice button.die:focus-visible{outline:2px solid #9d3937;outline-offset:3px}.die span{border-radius:50%}.die .die-number{grid-column:1 / -1;grid-row:1 / -1;align-self:center;text-align:center;color:#27231f;font:bold 24px Arial,sans-serif}.die .visible{background:#27231f}.die.unknown{display:flex;align-items:center;justify-content:center;box-sizing:border-box;color:#27231f;font:bold 32px/1 Arial,sans-serif}.calculation{width:100%;display:grid;gap:7px;margin:0;font:18px/1.3 Arial,sans-serif}.calculation div{display:flex;justify-content:space-between;gap:12px}.calculation dt{min-width:0}.calculation dd{margin:0;font-weight:bold;font-variant-numeric:tabular-nums}.calculation .total{border-top:1px solid #ab9b7c;padding-top:9px;font-weight:bold}.total dd{font-size:22px}
</style>
