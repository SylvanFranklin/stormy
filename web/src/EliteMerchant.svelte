<script>
  import { giftImage, giftLabel } from './gift-stacks.ts';
  let { market, card, offers, onoffers, payment, onpayment, paymentTotal, merchantOfferValue } = $props();
  function toggle(id) { onoffers(offers.includes(id) ? offers.filter(item => item !== id) : [...offers, id]); }
</script>
<section class="merchant" aria-label={market.single ? 'Harbor Market exchange' : 'Elite Merchant exchange'}>
  <img class="card" src={card} alt={market.single ? 'Harbor Market hospitality card' : 'Elite Merchant hospitality card'}>
  <div class="merchant-scroll" data-gift-drop="payment">
    <p>Select merchant gifts to take and gifts on your ship to give{market.single ? ' in a single exchange' : ''}. Gifts given must be worth at least as much Fame.</p>
    <h3>Merchant · {merchantOfferValue} Fame</h3>
    <div class="gifts">{#each market.offers as gift (gift.id)}<button aria-label={`Select ${giftLabel(gift)}`} aria-pressed={offers.includes(gift.id)} onclick={() => toggle(gift.id)}><img src={giftImage(gift)} alt=""></button>{:else}<p>No {market.single ? '' : 'light '}gifts remain.</p>{/each}</div>
    {#if payment.length}<h3>Selected to give · {paymentTotal} Fame</h3><div class="gifts">{#each payment as item (item.id)}<button aria-label={`Return ${giftLabel(item.gift)} to ship`} onclick={() => onpayment(item.id)}><img src={giftImage(item.gift)} alt=""></button>{/each}</div>{/if}
  </div>
</section>
<style>
.merchant{height:100%;min-height:0;box-sizing:border-box;display:flex;flex-direction:column;padding:4px;container-type:inline-size;color:#171717}.card{display:block;flex:none;width:100%;height:auto}.merchant-scroll{margin-top:8px;padding:8px;min-height:100px;overflow:auto;background:var(--paper);color:var(--ink)}.merchant p{margin:0;font:14px/1.4 Arial,sans-serif}.merchant h3{margin:8px 0;text-align:center;font:21px Georgia,serif}.gifts{display:flex;flex-wrap:wrap;gap:8px}.gifts button{width:min(var(--ship-token-size,64px), (100% - 16px) / 3);aspect-ratio:1;padding:0;border:0;border-radius:50%;background:transparent;cursor:pointer}.gifts button[aria-pressed="true"]{outline:3px solid #b47b16;outline-offset:2px}.gifts img{display:block;width:100%;height:100%;object-fit:contain}
</style>
