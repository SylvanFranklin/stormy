<script>
  import { giftImage, giftLabel } from './gift-stacks.ts';
  let {
    title = '', current = null, required = null, detail = '', showTitle = true, countFirst = false, allowAllies = false,
    onopenallies = null, allyLabel = 'Open neighboring allies',
    items = [], availableItems = [], onavailable = null, showStaging = false, fullWidthStaging = false, dropTarget = 'payment', connected = true,
    onstart = null, onmove = null, onend = null, oncancel = null, onselect = null
  } = $props();
</script>
<section class="payment-area" data-gift-drop={dropTarget === 'payment' ? 'payment' : undefined} data-teukros-drop={dropTarget === 'teukros' ? '' : undefined} data-raid-drop={dropTarget === 'raid' ? '' : undefined} data-allow-allies={allowAllies} aria-label={title || 'Payment'}>
  {#if showTitle && (title || current !== null)}
    <h3>{#if countFirst && current !== null}<span>{current}{#if required !== null}/{required}{/if}</span>{/if}{#if title}{#if countFirst && current !== null}<span aria-hidden="true">|</span>{/if}<span>{title}</span>{#if !countFirst && current !== null}<span aria-hidden="true">|</span>{/if}{/if}{#if !countFirst && current !== null}<span>{current}{#if required !== null}/{required}{/if}</span>{/if}</h3>
  {/if}
  {#if detail}<div class="detail">{detail}</div>{/if}
  <div class="payment-items">
    {#each items as item (item.id)}
      <button disabled={!connected} data-gift-id={dropTarget === 'payment' ? item.id : undefined} title={item.title || undefined} aria-label={item.label || giftLabel(item.gift)} data-press-ignore onpointerdown={(event) => onstart?.(event,item)} onpointermove={(event) => onmove?.(event)} onpointerup={(event) => onend?.(event)} onpointercancel={(event) => oncancel?.(event)} onclick={() => onselect?.(item)}><img src={item.src || giftImage(item.gift)} alt="" draggable="false"></button>
    {/each}
  </div>
  {#if allowAllies && onopenallies}<button class="allies" onclick={onopenallies}>{allyLabel}</button>{/if}
  {#if showStaging}<div class="available-staging" class:full-width={fullWidthStaging}><div class="available-label">Staging Area</div><div class="available-items" data-gift-drop="payment-staging">{#each availableItems as item (item.id)}<button disabled={!connected} data-gift-id={item.id} data-press-ignore title={item.title} aria-label={`${item.title}; click to move to payment, or drag to the ship`} onpointerdown={(event) => onstart?.(event,item)} onpointermove={(event) => onmove?.(event)} onpointerup={(event) => onend?.(event)} onpointercancel={(event) => oncancel?.(event)} onclick={(event) => onavailable?.(item,event)}><img src={giftImage(item.gift)} alt="" draggable="false"></button>{/each}</div></div>{/if}
</section>
<style>
.payment-area{height:100%;min-height:0;box-sizing:border-box;padding:12px;display:flex;flex-direction:column;overflow:auto;container-type:inline-size;color:var(--ink);border:2px dashed #746c59;background:var(--paper)}.payment-area h3{display:flex;justify-content:center;align-items:baseline;gap:.35em;margin:0 0 8px;text-align:center;font-size:21px;font-weight:normal}.detail{text-align:center;margin-bottom:12px;font:14px Arial,sans-serif}.payment-items{flex:1;min-height:80px;display:flex;align-content:flex-start;align-items:flex-start;flex-wrap:wrap;gap:8px}.payment-items button{position:relative;width:var(--ship-token-size,64px);height:var(--ship-token-size,64px);padding:0;border:0;background:transparent;cursor:grab;touch-action:none}.payment-items img{display:block;width:100%;height:100%;object-fit:contain}.available-staging{flex:none;margin-top:auto;padding:8px;background:#f0e9d3}.available-staging.full-width{margin-left:-12px;margin-right:-12px;padding:0;background:transparent}.available-label{text-align:center;font:21px Georgia,serif;margin:0 0 8px}.available-items{min-height:48px;display:flex;flex-wrap:wrap;gap:8px}.available-items button{width:min(var(--ship-token-size,64px), (100% - 16px) / 3);aspect-ratio:1;flex:none;padding:0;border:0;background:transparent;cursor:grab;touch-action:none}.full-width .available-items{justify-content:center;gap:8px;padding:0 4px}.full-width .available-items button{width:var(--ship-token-size,64px)}.available-items img{width:100%;height:100%;object-fit:contain}.allies{align-self:center;padding:8px;margin-top:8px;cursor:pointer}
</style>
