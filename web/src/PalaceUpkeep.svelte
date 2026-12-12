<script>
  import { giftImage, giftLabel } from './gift-stacks.ts';
  import { atPalace, palaceGiftArea, palaceStoredCounts } from './palace-gifts.ts';
  let { palace, giftIds = [], boardGifts = {}, connected = false, draggingId = null, onflip, onstart, onmove, onend, oncancel } = $props();
  let gifts = $derived(Object.entries(boardGifts).filter(([, gift]) => atPalace(gift,palace)));
  let counts = $derived(palaceStoredCounts(gifts.map(([,gift])=>gift)));
</script>
<div class="palace-upkeep">
  {#each ['stored', 'circulating'] as area}
    <section aria-label={area === 'stored' ? 'Stored gifts' : 'Circulating gifts'} data-gift-drop={`palace-${area}`}>
      <h3>{area === 'stored' ? `Stored (${counts.gifts}/${palace.rank}) · Soldiers (${counts.soldiers}/${palace.rank})` : 'Circulating'}</h3>
      <div class="gifts">
        {#each gifts.filter(([, gift]) => palaceGiftArea(gift) === area) as [id, gift] (id)}
          <button data-gift-id={id} data-flip={!gift.components && giftIds.includes(id) ? "gift" : undefined} title={giftLabel(gift)} disabled={!connected} class:drag-source={draggingId === id} aria-label={`${giftLabel(gift)}; ${gift.components ? 'click to separate or drag' : giftIds.includes(id) ? 'click to flip or drag' : 'drag'}`} data-press-ignore onpointerdown={(event) => onstart(event,id,gift)} onpointermove={onmove} onpointerup={onend} onpointercancel={oncancel} onclick={() => onflip(id)}><img src={giftImage(gift)} alt="" draggable="false"></button>
        {/each}
      </div>
    </section>
  {/each}
</div>
<style>
[data-flip]{position:relative}

.palace-upkeep{display:grid;grid-template-columns:1fr 1fr;background:var(--paper);color:var(--ink);min-height:230px}section{min-width:0;padding:10px;min-height:210px}section+section{border-left:2px solid #000}h3{font-size:18px;font-weight:normal;text-align:center;margin:0 0 12px}.gifts{display:flex;flex-wrap:wrap;justify-content:center;align-content:start;gap:8px;min-height:150px}.gifts button{width:max(100px,var(--ship-token-size,100px));max-width:100%;padding:0;border:0;background:transparent;cursor:grab;touch-action:none}.gifts img{display:block;width:100%;height:auto}.gifts button:disabled{cursor:default}.gifts button:focus-visible{outline:2px solid #b47b16;outline-offset:3px}.drag-source{opacity:.25}
</style>
