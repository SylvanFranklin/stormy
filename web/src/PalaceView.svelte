<script>
  import { giftImage, giftLabel } from './gift-stacks.ts';
  import { boardSize } from './board-sites.ts';
  let { palace, game, boardGifts = {}, interactive = false, onstart, onmove, onend, oncancel, onsplit } = $props();
  const colorAsset = color => color === 'orange' ? 'yellow' : color;
  let items = $derived([
    ...(game?.alliances?.[palace.id] || []).map(color => ({src:`/assets/tokens/ally-${colorAsset(color)}.webp`, label:`${color} alliance`, shipSize:true})),
    ...(game?.sackedPalaces?.[palace.id] || []).map(color => ({src:`/assets/tokens/sacked-${color}.webp`, label:`${color} sacked marker`, shipSize:true})),
    ...Object.entries(boardGifts).filter(([,gift]) => Math.abs(gift.x * boardSize.width - palace.x) < .01 && Math.abs(gift.y * boardSize.height - palace.y) < .01).map(([id,gift]) => ({id,gift,src:giftImage(gift), label:giftLabel(gift), shipSize:true})),
    ...(game?.helens || []).filter(token => !token.owner && token.palaceId === palace.id).map(() => ({src:'/assets/tokens/helen-back.webp', label:'Face-down Helen', shipSize:true, helen:true}))
  ]);
</script>
<section class="inventory" aria-label={`Pieces at ${palace.name}`}>
  {#if items.length}<div class="tokens">{#each items as item}
    {#if item.gift}
      <button disabled={!interactive} data-gift-id={item.id} title={item.label} aria-label={`${item.label}; ${item.gift.components ? 'click to separate or drag' : 'drag to stack'}`} data-press-ignore onpointerdown={(event)=>onstart(event,item.id,item.gift)} onpointermove={onmove} onpointerup={onend} onpointercancel={oncancel} onclick={()=>onsplit(item.id)}><img src={item.src} alt="" draggable="false"></button>
    {:else}<img class:unwilling={item.helen && game?.helenWilling === false} class:ship-size={item.shipSize} src={item.src} alt={item.label} draggable="false">{/if}
  {/each}</div>{:else}<span>No pieces at this palace.</span>{/if}
</section>
<style>
.unwilling{rotate:180deg}
.tokens button{position:relative;width:var(--ship-token-size,64px);height:var(--ship-token-size,64px);border:0;padding:0;background:transparent;cursor:grab;touch-action:none}.tokens button img{width:100%;height:100%}
.inventory{min-height:80px;padding:10px;background:var(--paper);color:var(--ink-muted);font:14px Arial,sans-serif}.tokens{display:flex;flex-wrap:wrap;gap:8px}.tokens img{width:54px;height:54px;object-fit:contain}.tokens img.ship-size{width:var(--ship-token-size, 64px);height:var(--ship-token-size, 64px)}
</style>
