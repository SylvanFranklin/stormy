<script>
  import { alliesAdjacentToShip, giftsFromAdjacentAllies } from './neighboring-allies.ts';
  import { giftImage, giftLabel } from './gift-stacks.ts';
  import { palaceGiftArea } from './palace-gifts.ts';
  import { teukrosPayments } from './news-from-teukros.ts';

  let { room, color, onclose, allowPayment = false, paymentOptions = null, paymentLabel = 'Sea Peoples', onstart = null, onmove = null, onend = null, oncancel = null, onchoose = null, selectedPayments = [] } = $props();
  let allies = $derived(alliesAdjacentToShip(room, color));
  let gifts = $derived(giftsFromAdjacentAllies(room, color));
  let payments = $derived(!allowPayment ? [] : paymentOptions || teukrosPayments(room,color).filter(option=>option.source==='ally'));
</script>

<section class="allies-view" aria-label="Neighboring allies">
  <header><div><span>ALLY INVENTORIES</span><h2>Neighboring allies</h2></div><button class="shimmer-action" onclick={onclose}>Close</button></header>
  {#if allies.length}
    <div class="allies-list">
      {#each allies as palace (palace.id)}
        {@const inventory = gifts.filter(entry => entry.palaceId === palace.id)}
        <section class="ally-inventory" aria-label={`${palace.name} inventory`}>
          <h3>{palace.name} <small>Rank {palace.rank}</small></h3>
          {#if inventory.length}
            <div class="gifts">{#each inventory as entry (entry.id)}
              {@const option = payments.find(item=>item.rootId===entry.id && !selectedPayments.some(selected=>selected.rootId===item.rootId && selected.partId===item.partId))}
              {#if option && onstart}
                <button class="gift selectable" title={`Drag one ${paymentLabel} token to the selection area`} aria-label={`${paymentLabel} at ${palace.name}; drag to the selection area or click to select`} data-press-ignore onpointerdown={(event)=>onstart(event,option)} onpointermove={onmove} onpointerup={onend} onpointercancel={oncancel} onclick={()=>onchoose(option)}><img src={giftImage(entry.gift)} alt="" draggable="false"><span>{giftLabel(entry.gift)}</span><small>{palaceGiftArea(entry.gift)}</small></button>
              {:else}<div class="gift" title={`${giftLabel(entry.gift)} · ${palaceGiftArea(entry.gift)}`}>
                <img src={giftImage(entry.gift)} alt={giftLabel(entry.gift)} draggable="false">
                <span>{giftLabel(entry.gift)}</span><small>{palaceGiftArea(entry.gift)}</small>
              </div>{/if}
            {/each}</div>
          {:else}<p>No gifts at this ally.</p>{/if}
        </section>
      {/each}
    </div>
  {:else}<p class="empty">No neighboring allies are available from your ship’s location.</p>{/if}
</section>
<style>
.allies-view{grid-area:board;min-width:0;min-height:0;overflow:auto;background:var(--paper,#fcf8e7);border:7px solid var(--rule,#171717);padding:clamp(14px,2vw,28px);box-sizing:border-box;color:var(--ink,#171717)}header{display:flex;justify-content:space-between;align-items:center;gap:16px;border-bottom:2px solid currentColor;padding-bottom:12px}header span{font:700 11px Arial,sans-serif;letter-spacing:.12em}h2{margin:5px 0 0;font-size:clamp(24px,3vw,36px)}header button{padding:8px 18px;cursor:pointer}.allies-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:14px;padding-top:14px}.ally-inventory{border:2px solid #171717;background:#fff9e9;padding:12px}.ally-inventory h3{margin:0 0 12px;font-size:21px}.ally-inventory h3 small{float:right;font:12px Arial,sans-serif}.gifts{display:flex;flex-wrap:wrap;gap:12px}.selectable{border:0;background:transparent;padding:0;color:inherit;cursor:grab;touch-action:none}.selectable:focus-visible{outline:3px solid #e99d22}.gift{width:82px;text-align:center;font:12px/1.2 Arial,sans-serif}.gift img{width:64px;height:64px;object-fit:contain;display:block;margin:auto}.gift span,.gift small{display:block}.gift small{margin-top:3px;color:#665e4f}.empty,.ally-inventory p{font:14px Arial,sans-serif}
</style>
