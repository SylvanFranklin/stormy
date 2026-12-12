<script>
  import { giftImage, giftLabel } from './gift-stacks.ts';
  import { palaceGiftArea } from './palace-gifts.ts';
  import { palaceById } from './palaces.ts';
  import { resolveTradeSelection, tradeableGifts } from './upkeep-trade.ts';
  // color is the hero trading now; others watch the same allies without acting.
  let { room, color, canAct = false, connected = false, selection = $bindable({}), heroNames = {}, onsend } = $props();
  let offer = $derived(room.game?.upkeep?.offer);
  let view = $derived(resolveTradeSelection(room, color, selection));
  let active = $derived(canAct && connected && !offer);
  const owner = palace => room.game?.alliances?.[palace?.id]?.[0];
  const gifts = palace => tradeableGifts(room, palace);
  function pickMine(id) { selection = {mine:id, partner:null, give:[], take:[]}; }
  function pickPartner(id) { selection = {mine:view.mine?.id, partner:id, give:view.give, take:[]}; }
  function choose(side, id) {
    if (!active) return;
    // Gifts move at once between a hero's own allies; across heroes they are gathered into an offer.
    if (view.ownPartner) { onsend({type:'trade-upkeep-gift', id, palaceId:side === 'give' ? view.partner.id : view.mine.id}); return; }
    const list = view[side];
    selection = {mine:view.mine?.id, partner:view.partner?.id, give:view.give, take:view.take, [side]:list.includes(id) ? list.filter(item => item !== id) : [...list, id]};
  }
</script>

{#snippet giftList(palace, side, selected)}
  {@const list = gifts(palace)}
  {#if list.length}
    <div class="gifts">{#each list as [id, gift] (id)}
      <button class="gift" class:selected={selected.includes(id)} disabled={!active} title={giftLabel(gift)} aria-pressed={view.ownPartner ? undefined : selected.includes(id)} aria-label={`${giftLabel(gift)}, ${palaceGiftArea(gift)}`} onclick={() => choose(side, id)}>
        <img src={giftImage(gift)} alt="" draggable="false"><small>{palaceGiftArea(gift)}</small>
      </button>
    {/each}</div>
  {:else}<p class="empty">No gifts here.</p>{/if}
{/snippet}

<section class="upkeep-trade" aria-label="Trade between allies">
  {#if offer}
    {@const from = palaceById(offer.fromPalace)}{@const to = palaceById(offer.toPalace)}
    <header><span>TRADE OFFER</span><h2>{heroNames[offer.from]} offers a trade to {heroNames[offer.to]}</h2></header>
    <div class="columns">
      {#each [[from, offer.give, offer.from], [to, offer.take, offer.to]] as [palace, ids, hero]}
        <section><h3>{heroNames[hero]} gives from {palace.name}</h3>
          {#if ids.length}<div class="gifts">{#each ids as id (id)}{@const gift = room.boardGifts?.[id]}{#if gift}<div class="gift" title={giftLabel(gift)}><img src={giftImage(gift)} alt={giftLabel(gift)} draggable="false"></div>{/if}{/each}</div>
          {:else}<p class="empty">Nothing.</p>{/if}
        </section>
      {/each}
    </div>
  {:else if view.mine}
    <header><span>TRADE · {heroNames[color]}</span><h2>{view.ownPartner ? 'Click a gift to send it to the other ally.' : `Select gifts to give and to ask for, then propose the trade to ${heroNames[view.partnerOwner]}.`}</h2></header>
    <div class="columns">
      <section>
        <div class="tabs" role="group" aria-label="Your allies">{#each view.own as palace (palace.id)}<button class:current={palace.id === view.mine.id} aria-pressed={palace.id === view.mine.id} onclick={() => pickMine(palace.id)}>{palace.name}</button>{/each}</div>
        <h3>{view.mine.name} <small>Rank {view.mine.rank}</small></h3>
        {@render giftList(view.mine, 'give', view.give)}
      </section>
      <section>
        <div class="tabs" role="group" aria-label="Neighboring allies">{#each view.partners as palace (palace.id)}<button class:current={palace.id === view.partner?.id} aria-pressed={palace.id === view.partner?.id} onclick={() => pickPartner(palace.id)}>{palace.name} <small>{heroNames[owner(palace)]}</small></button>{/each}</div>
        {#if view.partner}
          <h3>{view.partner.name} <small>{heroNames[view.partnerOwner]} · Rank {view.partner.rank}</small></h3>
          {@render giftList(view.partner, 'take', view.take)}
        {/if}
      </section>
    </div>
  {:else}<p class="empty">No allies can trade.</p>{/if}
</section>

<style>
.upkeep-trade{display:flex;flex-direction:column;flex:1;min-height:0;background:var(--paper);color:var(--ink);overflow:auto}
header{padding:10px 14px;border-bottom:2px solid #000}header span{font:700 11px Arial,sans-serif;letter-spacing:.12em}h2{margin:4px 0 0;font-size:18px;font-weight:normal}
.columns{display:grid;grid-template-columns:1fr 1fr;flex:1}.columns>section{min-width:0;padding:10px}.columns>section+section{border-left:2px solid #000}
h3{font-size:18px;font-weight:normal;margin:8px 0 10px;text-align:center}h3 small{font:12px Arial,sans-serif;margin-left:6px}
.tabs{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}.tabs button{padding:4px 10px;cursor:pointer;border:2px solid #171717;background:#fff9e9;color:inherit;font:inherit}.tabs button.current{background:#171717;color:#fff7e9}.tabs small{font:11px Arial,sans-serif;opacity:.8}
.gifts{display:flex;flex-wrap:wrap;justify-content:center;gap:8px}.gift{width:max(90px,var(--ship-token-size,90px));padding:0 0 3px;border:3px solid transparent;background:transparent;color:inherit;text-align:center;cursor:pointer}.gift:disabled{cursor:default}.gift img{display:block;width:100%;height:auto}.gift small{font:11px Arial,sans-serif}.gift.selected{border-color:#e99d22;background:#fff0c9}.gift:focus-visible{outline:2px solid #b47b16;outline-offset:3px}
.empty{text-align:center;font:14px Arial,sans-serif}
</style>
