<script>
  let { selectedShip } = $props();
</script>

{#snippet guide()}
  {@const groups = [
    {cards:['005-willing','010-unwilling'], title:'Willing / Unwilling', count:10, text:'Set Helen\'s mood. Unwilling Helens turn upside down.'},
    {cards:['015-escape-1'], title:'Helen Escapes', count:4, text:'If Helen is Unwilling, the named hero may remove a Helen.'},
    {cards:['021-hermes'], title:'Hermes', count:2, text:'Shuffle the Helens among palaces in three lands.'},
    {cards:['019-pleisthenes','020-agauos'], title:'Sons of Helen', count:2, text:'End-game Fame stakes for Menelaus and Helen\'s holder.'},
  ]}
  {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
  <div class="year-guide" aria-label="Upkeep phase guide">
    <section class="year-guide-col">
      <h3><span>1</span> Helen Year card</h3>
      <p>Each turn opens with <strong>one card</strong> for everyone. All heroes confirm it.</p>
      <figure class="year-guide-seasons">
        <div>{#each ['001-summer','002-autumn','003-winter','004-spring'] as card}<img src={`/cards/helen-year/${card}.webp`} alt={`${card.slice(4)} season card`}>{/each}</div>
        <figcaption><strong>Seasons ×4.</strong> Each sets the Voyage deck and a bonus for the turns that follow.</figcaption>
      </figure>
      <ol class="year-guide-groups">
        {#each groups as group}
          <li><span class="year-guide-cards">{#each group.cards as card}<img src={`/cards/helen-year/${card}.webp`} alt="">{/each}</span><div><h4>{group.title} <small>×{group.count}</small></h4><p>{group.text}</p></div></li>
        {/each}
      </ol>
    </section>
    <section class="year-guide-col">
      <h3><span>2</span> Allied palaces</h3>
      <p>Then, if any hero has allies, upkeep runs before the voyage.</p>
      <div class="year-guide-step">
        <div class="year-guide-scene" aria-hidden="true"><span class="year-guide-palace"><img src="/assets/city.png" alt=""><img class="year-guide-ally" src={`/assets/tokens/ally-${guideShip}.webp`} alt=""></span><b>→</b>{#each ['001','002','003'] as gift}<img class="year-guide-gift" src={`/gifts-v2/${gift}-back.webp`} alt="">{/each}</div>
        <div><h4>Generate</h4><p>Each <strong>allied palace</strong> that is not sacked draws <strong>gifts equal to its rank</strong>.</p></div>
      </div>
      <div class="year-guide-step">
        <div class="year-guide-scene" aria-hidden="true"><span class="year-guide-palace"><img src="/assets/city.png" alt=""><img class="year-guide-ally" src={`/assets/tokens/ally-${guideShip}.webp`} alt=""></span><b>⇄</b><span class="year-guide-palace"><img src="/assets/city.png" alt=""><img class="year-guide-ally" src={`/assets/tokens/ally-${guideShip === 'red' ? 'blue' : 'red'}.webp`} alt=""></span></div>
        <div><h4>Trade</h4><p>Allied palaces that share a <strong>land or sea</strong> can trade. In turn order, move gifts between your own allies, or offer a swap to another hero's ally.</p></div>
      </div>
      <p class="year-guide-note">After trade, circulating gifts that a palace cannot store go back to the pool.</p>
    </section>
  </div>

{/snippet}
{@render guide()}

<style>
:global(.deck-detail) p{position:relative;color:var(--detail-color)}
:global(.deck-detail) p{margin:0}
.year-guide{position:relative;z-index:1;flex:1;align-self:stretch;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);min-height:0;margin:0 7px;overflow:auto;color:#3a2418;font-size:clamp(12px,min(1.15vw,1.9vh),16px);line-height:1.3;text-align:left}.year-guide-col{display:flex;flex-direction:column;gap:clamp(6px,1.2vh,12px);min-width:0;min-height:0;padding:clamp(10px,1.4vw,20px)}.year-guide-col+.year-guide-col{border-left:7px solid var(--detail-border)}.year-guide h3{display:flex;align-items:center;gap:8px;margin:0;color:var(--detail-color);font:bold 1.35em Georgia,serif}.year-guide h3 span{display:inline-grid;place-items:center;width:1.5em;height:1.5em;border-radius:50%;background:var(--detail-color);color:var(--detail-ink,#fff);font-size:.75em}.year-guide h4{margin:0 0 2px;color:var(--detail-color);font-size:1.05em}.year-guide h4 small{font-weight:normal;opacity:.65}.year-guide strong{color:var(--detail-color)}:global(.deck-detail) .year-guide p{margin:0;color:inherit}.year-guide figure{margin:0}.year-guide-seasons div{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(6px,1vw,12px)}.year-guide-seasons img{display:block;width:100%;max-height:22vh;object-fit:contain;filter:drop-shadow(0 2px 4px #0004)}.year-guide-seasons figcaption{margin-top:4px}.year-guide-groups{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(6px,1vh,10px) clamp(8px,1.2vw,16px);margin:0;padding:0;list-style:none}.year-guide-groups li{display:flex;align-items:center;gap:8px;min-width:0}.year-guide-cards{display:flex;flex:none}.year-guide-cards img{display:block;height:clamp(40px,8vh,80px);width:auto;box-shadow:0 1px 4px #0005}.year-guide-cards img+img{margin-left:-35%}.year-guide-step{--palace:clamp(44px,8vh,80px);display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:clamp(8px,1.2vw,16px);padding:clamp(6px,1vh,12px);border-left:6px solid var(--detail-color);background:color-mix(in srgb,var(--detail-color) 7%,transparent)}.year-guide-scene{display:flex;align-items:center;gap:calc(var(--palace) * .12);width:calc(var(--palace) * 3);color:var(--detail-color)}.year-guide-scene b{flex:none;font-size:calc(var(--palace) * .35)}.year-guide-palace{position:relative;display:block;flex:none;width:var(--palace);margin-right:calc(var(--palace) * .18)}.year-guide-palace>img:first-child{display:block;width:100%}.year-guide-ally{position:absolute;right:-18%;bottom:-12%;width:55%;filter:drop-shadow(0 1px 2px #0007)}.year-guide-gift{flex:none;width:calc(var(--palace) * .45);height:auto;filter:drop-shadow(0 1px 2px #0006)}.year-guide-gift+.year-guide-gift{margin-left:calc(var(--palace) * -.2)}:global(.deck-detail) .year-guide .year-guide-note{font-size:.9em;font-style:italic;opacity:.85}@media (max-width:700px){.year-guide{grid-template-columns:1fr;font-size:11px}}@media (max-width:700px){.year-guide-col+.year-guide-col{border-left:0;border-top:7px solid var(--detail-border)}}
</style>
