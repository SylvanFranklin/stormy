<script>
  let { palace, alliances = [], sacked = [], hiddenOwners = [], players = [], connected, position, onclose, onchange, onaddgift, giftCount = 0, canAddGift = false } = $props();
  import { playerColors as colors, heroColors } from './heroes.ts';
</script>
<svelte:window onkeydown={(event) => { if (event.key === 'Escape') onclose(); }} />
<div class="palace-popup" role="dialog" tabindex="-1" aria-label={`${palace.name} palace status`} style:left={`${position.x}px`} style:top={`${position.y}px`}>
  <header><div><h3>{palace.name}</h3><span>Rank {palace.rank} · Admin controls</span></div><button class="close" onclick={onclose} aria-label="Close palace status">×</button></header>
  <div class="status-grid"><span></span><strong>Allied</strong><strong>Sacked</strong><strong>Hidden</strong>
    {#each colors as color}
      <span class="color-label"><i style:background={`var(--${heroColors[color]}-dark)`}></i>{color}</span>
      <label><span class="sr-only">{color} allied at {palace.name}</span><input type="checkbox" checked={alliances.includes(color)} disabled={!connected || (!players.includes(color) && !alliances.includes(color)) || (alliances.length > 0 && !alliances.includes(color))} onchange={(event) => onchange('allied',color,event.currentTarget.checked)}></label>
      <label><span class="sr-only">{color} sacked {palace.name}</span><input type="checkbox" checked={sacked.includes(color)} disabled={!connected || (sacked.length > 0 && !sacked.includes(color))} onchange={(event) => onchange('sacked',color,event.currentTarget.checked)}></label>
      <label><span class="sr-only">{color} hidden at {palace.name}</span><input type="checkbox" checked={hiddenOwners.includes(color)} disabled={!connected || (hiddenOwners.length > 0 && !hiddenOwners.includes(color))} onchange={(event) => onchange('hidden',color,event.currentTarget.checked)}></label>
    {/each}
  </div>
  <button class="add-gift" disabled={!connected || !canAddGift} onclick={onaddgift}>Add gift to city</button>
  <p class="gift-count">{giftCount} {giftCount === 1 ? 'gift' : 'gifts'} stored{!canAddGift ? ' · Gift deck empty' : ''}</p>
</div>
<style>
.palace-popup{position:fixed;z-index:90;width:240px;box-sizing:border-box;padding:14px;background:var(--paper);color:var(--ink);border:4px solid var(--rule);box-shadow:0 8px 24px #0006;font:13px Arial,sans-serif}header{display:flex;justify-content:space-between;align-items:start;gap:8px;margin-bottom:12px}h3{font:18px Georgia,serif;margin:0 0 3px}header span{font-size:11px;color:var(--ink-muted)}.close{border:0;background:transparent;color:var(--ink);font-size:24px;line-height:1;cursor:pointer}.status-grid{display:grid;grid-template-columns:1fr 42px 42px 42px;gap:9px;align-items:center}.status-grid strong{text-align:center;font-size:11px}.status-grid label{text-align:center}.status-grid input{accent-color:var(--charcoal);width:16px;height:16px;cursor:pointer}.color-label{text-transform:capitalize;display:flex;align-items:center;gap:7px}.color-label i{width:10px;height:10px;border-radius:50%;border:1px solid var(--rule)}.add-gift{width:100%;margin-top:14px;padding:8px;border:1px solid var(--charcoal);background:var(--charcoal);color:var(--paper);cursor:pointer}.add-gift:not(:disabled):hover{background:#3a3835}.add-gift:disabled{opacity:.5;cursor:default}.gift-count{margin:7px 0 0;color:var(--ink-muted);font-size:11px}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
</style>
