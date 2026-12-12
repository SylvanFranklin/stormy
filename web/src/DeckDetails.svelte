<script>
  let { combatCount, currentSeason, detailShipWidth, detailDeckWidth, statusBarHeight, selectedDeck = $bindable(), deckCount, deckTotal, deckCards, cardName, showDeckHover, hideDeckHover } = $props();
</script>

{#snippet deckDetails(combatCount)}
  {@const titles = {voyage:'Voyage Deck',theme:'Theme Deck',hospitality:'Hospitality Deck','helen-year':'Helen Year Deck',combat:'Combat Deck'}}
  {@const colors = {voyage:({spring:'#0e420c',summer:'#e89d20',autumn:'#86144d',winter:'#001f40'}[currentSeason] || '#001f40'),theme:'var(--phase-arrival)',hospitality:'#4da1f6','helen-year':'#081d3f',combat:'#b44041'}}
  <div class="deck-detail-layout deck-list-layout" style:--ship-width={`${detailShipWidth || 150}px`} style:--deck-width={`${detailDeckWidth}px`} style:--detail-color={selectedDeck === 'combat' ? '#821744' : colors[selectedDeck]} style:--detail-border={selectedDeck === 'combat' ? 'linear-gradient(#2a579e 50%, #821744 50%)' : colors[selectedDeck]}  style:--status-bar-height={`${statusBarHeight || 47}px`}>
    <section class="deck-detail deck-list-detail" aria-label={`${titles[selectedDeck]} details`}>
      <button type="button" class="deck-list-close shimmer-action" onclick={() => selectedDeck = null} aria-label={`Close ${titles[selectedDeck]}`}>Close</button>
      <header class="deck-list-head"><h2>{titles[selectedDeck]}</h2><p>{deckCount(selectedDeck, combatCount)} of {deckTotal(selectedDeck)} cards remaining</p><small class="deck-list-disclaimer">Not in draw order</small></header>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex: The card list scrolls and must be keyboard-scrollable. -->
      <div class="deck-list" class:voyage-list={selectedDeck === 'voyage'} role="region" aria-label={`Cards in the ${titles[selectedDeck]}`} tabindex="0">
        {#each deckCards(selectedDeck) as card, index (`${card}-${index}`)}<img src={card} alt={cardName(card)} loading="lazy" onpointerenter={() => showDeckHover(card)} onpointerleave={hideDeckHover}>{:else}<p class="deck-list-empty">This deck has no cards.</p>{/each}
      </div>
    </section>
  </div>
{/snippet}
{@render deckDetails(combatCount)}

<style>
.deck-detail-layout{grid-area:board;position:relative;min-height:0;--close-width:max(38px, calc(var(--ship-width) - var(--deck-width) - 8px));--cutout-width:0px;--cutout-height:0px}
.deck-detail{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;padding:0 0 var(--cutout-height);background:var(--detail-border);text-align:center;clip-path:polygon(0 0,100% 0,100% calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) 100%,0 100%)}
.deck-detail::before{content:"";position:absolute;z-index:0;inset:7px;background:var(--paper);clip-path:polygon(0 0,100% 0,100% calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) 100%,0 100%)}
.deck-detail h2,.deck-detail p{position:relative;color:var(--detail-color)}
.deck-detail h2{margin:0 0 12px}
.deck-detail p{margin:0}
@media (max-width:700px){.deck-detail-layout{--close-width:max(38px,var(--ship-width))}}
.deck-list-detail{justify-content:flex-start;padding:16px 18px 7px}
.deck-list-detail>*{position:relative}
.deck-list-head{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}
.deck-detail .deck-list-head h2{margin:0;color:var(--detail-color)}
.deck-detail .deck-list-head p{margin:0;color:#3a2418}
.deck-list-head{margin-bottom:10px}
.deck-list-detail>.deck-list-close{position:absolute;top:14px;right:18px;z-index:2;display:grid;place-items:center;width:80px;height:32px;padding:0;border:0;background:var(--detail-color);color:var(--detail-ink,#fff);font:bold 16px/1 Georgia,serif;cursor:pointer}
.deck-list-close:hover{filter:brightness(1.15)}
.deck-list-close:focus-visible{outline:2px solid #fff;outline-offset:-4px}
.deck-detail .deck-list-disclaimer{color:#3a2418;font-size:.8em;font-style:italic;opacity:.75}
.deck-list{flex:1;align-self:stretch;display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;min-height:0;overflow-y:auto;padding:2px 4px 12px;align-content:start}
.deck-list.voyage-list{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}
.deck-list img{display:block;width:100%;height:auto;border-radius:0}
.deck-detail .deck-list-empty{grid-column:1/-1;color:#3a2418}
/* With island borders off, the paper covers the colored frame. */
:global(main.hide-island-borders) .deck-detail::before{inset:0}
</style>
