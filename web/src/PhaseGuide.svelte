<script>
  import YearGuide from './YearGuide.svelte';
  import boardImage from './assets/board.webp';
  import { pips } from './dice-pips';
  // These guides fill the whole panel and have no title bar.
  const barless = ['voyage','storm-resolution','hospitality','helen','end'];
  let { selectedShip, voyageGuide, voyageMapWidth = $bindable(), voyageMapHeight = $bindable(), voyageMapView, heroNames, heroColors, boardSize, gridNodeById, seaRegions, phases, phaseSource = null, detailShipWidth, detailDeckWidth, statusBarHeight, selectedPhase = $bindable(), palaceById, zoomedCloseupBounds, state, shipSlots, shipSize } = $props();
</script>

{#snippet voyageGuideView()}
  {@const guide = voyageGuide}
  {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
  {@const otherShip = guideShip === 'red' ? 'green' : 'red'}
  {@const voyages = [{ship:guideShip, route:guide.route, badges:guide.badges}, {ship:otherShip, route:guide.seaRoute, badges:guide.seaBadges}]}
  {@const week = /^week (\d)$/.exec(phaseSource || '')?.[1]}
  {@const stage = {'pre-voyage':0,'inter-voyage':0,'voyage-end':1}[phaseSource]}
  <div class="voyage-guide-scroll"><div class="voyage-guide" class:has-focus={week || stage !== undefined} aria-label="Voyage phase guide">
    <figure class="voyage-guide-card" class:focus={!!week}>
      <div class="voyage-guide-card-row">
      <div class="voyage-guide-main-card"><img src={guide.card} alt={`${guide.season} voyage card, priority 7, with storm`}><span style:left="72%" style:top="22.5%">1</span><span style:left="93%" style:top="36.8%">2</span><span style:left="64%" style:top="57.6%">3</span></div>
      <div class="voyage-guide-seasons" aria-label="Voyage cards from other seasons, without storms">{#each guide.examples.slice(0, 2) as option}<img src={option.card} alt={`${option.name} voyage card, priority ${option.priority}`}>{/each}</div>
      </div>
      <section class="voyage-guide-key voyage-guide-steps" class:focus={!!week} aria-label="How a voyage works">
        <h3>Voyage{#if week}: week {week} of 4{/if}</h3>
        <ol>
          <li><b></b><i>Deal</i><em>Each hero draws four voyage cards.</em></li>
          <li><b></b><i>Choose</i><em>Each week, each hero secretly picks one.</em></li>
          <li><b></b><i>Sail</i><em>Lowest priority first, ships and storms.</em></li>
          <li><b></b><i>Repeat</i><em>Four weeks, or until you reach a palace.</em></li>
        </ol>
      </section>
      <section class="voyage-guide-key" aria-label="Voyage card key">
        <h3>Voyage card</h3>
        <ol>
          <li><b>1</b><i>Priority</i><em>Lowest sails first.</em></li>
          <li><b>2</b><i>Winds</i><em>Distance each way, straight line. Dark water costs 2.</em></li>
          <li><b>3</b><i>Storm</i><em>Moves the storm one step.</em></li>
        </ol>
      </section>
    </figure>
    <figure class="voyage-guide-map" bind:clientWidth={voyageMapWidth} bind:clientHeight={voyageMapHeight}>
      <svg viewBox={`${voyageMapView.x} ${voyageMapView.y} ${voyageMapView.width} ${voyageMapView.height}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${heroNames[guideShip]} sails through three seas to Paphos; ${heroNames[otherShip]} sails through two seas and ends at sea; Thebes and its three approach circles`}>
        <image href={boardImage} width={boardSize.width} height={boardSize.height} />
        <g style:--route-color="var(--detail-color)">{#each guide.approaches as node}<line class="voyage-guide-thebes-route" x1={node.x} y1={node.y} x2={guide.thebes.x} y2={guide.thebes.y} /><circle class="voyage-guide-reach" cx={node.x} cy={node.y} r="19" />{/each}</g>
        <circle class="voyage-guide-thebes-palace" cx={guide.thebes.x} cy={guide.thebes.y} r="26" />
        {#each voyages as voyage}
          {@const end = voyage.route.at(-1)}
          <g style:--route-color={`var(--${heroColors[voyage.ship]}-dark)`}>
            <polyline class="arrival-guide-route-outline" points={voyage.route.map(node => `${node.x},${node.y}`).join(' ')} />
            <polyline class="arrival-guide-route" points={voyage.route.map(node => `${node.x},${node.y}`).join(' ')} />
            <circle class="arrival-guide-start" cx={voyage.route[0].x} cy={voyage.route[0].y} r="13" />
            {#each voyage.badges as node, index}<g class="voyage-guide-badge"><circle cx={node.x} cy={node.y} r="22" /><text x={node.x} y={node.y}>{index + 1}</text></g>{/each}
            <image href={`/assets/tokens/ship-${voyage.ship}.webp`} x={end.x - 40} y={end.y - 40} width="80" height="80" />
          </g>
        {/each}
      </svg>
    </figure>
    <div class="voyage-guide-legend" aria-label="Seas traveled">
      <p class="voyage-guide-legend-item" style:--route-color={`var(--${heroColors[guideShip]}-dark)`}><strong>{heroNames[guideShip]}</strong> touches <strong>3 seas</strong> and reaches Paphos: draw <strong>3</strong> Theme cards, then Encounter.</p>
      <p class="voyage-guide-legend-item" style:--route-color={`var(--${heroColors[otherShip]}-dark)`}><strong>{heroNames[otherShip]}</strong> touches <strong>2 seas</strong> and ends at sea: draw <strong>2 + 1</strong>, but no Encounter.</p>
      <p class="voyage-guide-legend-item voyage-guide-legend-thebes"><strong>Thebes</strong> (bottom): enter or leave only through the 3 circles outside the delta.</p>
    </div>
    <ol class="voyage-guide-stages" aria-label="Voyage stages">
      <li class:focus={stage === 0} style:--option-color="var(--phase-pre-voyage)"><h3>Voyage cards <small>before week 1 and between weeks</small></h3><p>Play Voyage Theme cards, in turn order. With one playable card, <em>Continue to end of voyage</em> skips the rest.</p></li>
      <li class:focus={stage === 1} style:--option-color="var(--phase-arrival)"><h3>Post-voyage <small>voyage over</small></h3><p><strong>1 Theme card per sea.</strong> Odysseus +1. At sea +1, no Encounter. Max <strong>7</strong>.</p></li>
    </ol>
  </div></div>
{/snippet}
{#snippet arrivalGuide(remaining, total)}
  {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
  {@const route = ['12,3','11,4','10,5','9,5','8,6','8,7','9,8','10,7'].map(gridNodeById)}
  {@const seas = ['issikon-pelagos','lykion-pelagos','aigyption-pelagos'].map(id => seaRegions.find(region => region.id === id))}
  {@const end = route.at(-1)}
  <div class="arrival-guide" aria-label="Arrival phase guide">
    <figure class="arrival-guide-map">
      <svg viewBox="652 268 438 505" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${heroNames[guideShip]}'s voyage through three seas to Paphos`} style:--route-color={`var(--${heroColors[guideShip]}-dark)`}>
        <image href={boardImage} width={boardSize.width} height={boardSize.height} />
        {#each seas as sea}<path class="arrival-guide-sea" d={`${sea.path} ${sea.fillPath ?? ''}`} fill-rule="evenodd" />{/each}
        <polyline class="arrival-guide-route-outline" points={route.map(node => `${node.x},${node.y}`).join(' ')} />
        <polyline class="arrival-guide-route" points={route.map(node => `${node.x},${node.y}`).join(' ')} />
        <circle class="arrival-guide-start" cx={route[0].x} cy={route[0].y} r="13" />
        {#each ['11,4','9,5','9,8'].map(gridNodeById) as node, index}<g class="arrival-guide-badge"><circle cx={node.x} cy={node.y} r="22" /><text x={node.x} y={node.y}>{index + 1}</text></g>{/each}
        <image href={`/assets/tokens/ship-${guideShip}.webp`} x={end.x - 40} y={end.y - 40} width="80" height="80" />
      </svg>
      <figcaption><strong>Arrive at a palace</strong> once your voyage ends. Every sea your route touched counts.</figcaption>
    </figure>
    <div class="arrival-guide-chart">
      <strong class="seas-traveled-title">Seas traveled:</strong>
      <dl class="arrival-calculation" aria-label="Example seas traveled">
        {#each seas as sea, index}<div><dt><span class="arrival-guide-number">{index + 1}</span>{sea.id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ')}</dt><dd>+1</dd></div>{/each}
        <div class="total"><dt>Theme cards drawn</dt><dd>3</dd></div>
      </dl>
      <ul>
        <li><strong>Odysseus</strong> always draws one extra.</li>
        <li><strong>Still at sea?</strong> Draw one extra, but you miss the Encounter.</li>
        <li>Hold at most <strong>seven</strong>; discard down if you go over.</li>
      </ul>
    </div>
    <div class="arrival-guide-cards">
      <h2>Theme Deck</h2>
      <div class="arrival-guide-card-grid" aria-label="Theme deck and three drawn theme cards">
        <figure class="arrival-guide-deck"><figcaption aria-label={`${remaining} of ${total} cards remaining`}><sup>{remaining}</sup>&frasl;<sub>{total}</sub></figcaption><img src="/cards/theme/back.webp" alt="Face-down Theme deck"></figure>
        {#each [['/cards/theme/011-international-style.webp','International Style'],['/cards/theme/031-will-of-zeus.webp','Will of Zeus'],['/cards/theme/035-sea-god.webp','Sea God']] as [card, name]}<img src={card} alt={name}>{/each}
      </div>
      <p><strong>Theme cards are your powers.</strong> Most of what a hero can do beyond sailing and trading, from diplomacy boosts to storm escapes and interceptions, comes from the cards in hand.</p>
    </div>
  </div>
{/snippet}
{#snippet phaseBar(phase)}
  <div class="phase-detail-bar"><h2>{phases[phase][0]} phase</h2></div>
{/snippet}
{#snippet phaseDetails()}
  <div class="deck-detail-layout" style:--ship-width={`${detailShipWidth || 150}px`} style:--deck-width={`${detailDeckWidth}px`} style:--detail-color={phases[selectedPhase][1]} style:--detail-border={phases[selectedPhase][3] || phases[selectedPhase][1]} style:--detail-ink={phases[selectedPhase][2]} style:--detail-shadow={phases[selectedPhase][4]} style:--status-bar-height={`${statusBarHeight || 47}px`}>
    <section class="deck-detail phase-detail" class:no-bar={barless.includes(selectedPhase)} aria-label={`${phases[selectedPhase][0]} phase details`}>
      {#if !barless.includes(selectedPhase)}{@render phaseBar(selectedPhase)}{/if}
      {#if selectedPhase === 'helen-year'}<YearGuide {selectedShip} />{/if}
      {#if selectedPhase === 'voyage'}{@render voyageGuideView()}{/if}
      {#if selectedPhase === 'helen'}
        {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
        {#snippet ship(helen = false)}<span class="helen-guide-piece"><img src={`/assets/tokens/ship-${guideShip}.webp`} alt="Your ship">{#if helen}<img class="helen-guide-badge" src="/assets/tokens/helen-back.webp" alt="with a Helen">{/if}</span>{/snippet}
        {#snippet palace(helen = false, sacked = false, label = 'This palace')}<span class="helen-guide-piece"><img src={sacked ? '/assets/sackedcity.png' : '/assets/city.png'} alt={label}>{#if helen}<img class="helen-guide-badge" src="/assets/tokens/helen-back.webp" alt="with a Helen">{/if}</span>{/snippet}
        <div class="helen-guide" aria-label="Helen phase guide">
          <figure class="helen-guide-intro">
            <div class="helen-guide-art-wrap">
              <img class="helen-guide-art" src="/assets/helen-search.webp" alt="Helen at a palace window">
              <div class="helen-guide-identities">
                <figure><span class="helen-guide-token"><img src="/assets/tokens/helen-helen.webp" alt=""><span class="helen-guide-count" aria-label="1 real Helen">1</span></span><figcaption>Helen</figcaption></figure>
                <figure><span class="helen-guide-token"><img src="/assets/tokens/helen-illusion.webp" alt=""><span class="helen-guide-count" aria-label="9 illusions">9</span></span><figcaption>Illusion</figcaption></figure>
              </div>
            </div>
            <figcaption><strong>Find the real Helen.</strong> Face-down Helens wait at palaces and on ships. Only one is real; the rest are illusions.</figcaption>
          </figure>
          <ol class="helen-guide-cases">
            <li><div class="helen-guide-scene">{@render ship(true)}<span aria-hidden="true">⇄</span>{@render palace(true)}</div><div><h3>Both hold a Helen</h3><p>Secretly look at both and choose whether to swap. An illusion you find can be redeemed for <strong>5 Fame</strong>.</p></div></li>
            <li><div class="helen-guide-scene">{@render palace(true, false, 'Nearest other palace')}<span aria-hidden="true">→</span>{@render ship()}</div><div><h3>Only one holds a Helen</h3><p>The nearest Helen from another palace comes aboard; one you carried stays here.</p></div></li>
            <li><div class="helen-guide-scene">{@render ship()}<span aria-hidden="true">→</span><span class="helen-guide-piece lone-helen"><img src="/assets/tokens/helen-back.webp" alt="A Helen at any palace"></span></div><div><h3>Neither holds a Helen</h3><p>Secretly look at a Helen at any palace.</p></div></li>
            <li><div class="helen-guide-scene">{@render palace(true, true, 'Sacked palace')}<span aria-hidden="true">→</span>{@render ship()}</div><div><h3>After a successful sack</h3><p>Take the palace's Helen aboard, or compare if you already carry one.</p></div></li>
          </ol>        </div>
      {/if}
      {#if selectedPhase === 'storm-resolution'}
        {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
        <div class="encounter-guide approach-guide storm-guide" aria-label="Storm resolution guide">
          <figure class="encounter-guide-palace">
            <img class="storm-guide-art" src="/assets/storm-scene.webp" alt="A ship in a storm at sea">
            <figcaption>
              <p><strong>The storm hits each ship in its sea.</strong> <span class="storm-guide-extra">The dice set its strength, and the water can make it worse.</span></p>
              <dl class="storm-guide-modifiers" aria-label="Storm modifiers">
                <div><dt>Shallow water</dt><dd>+2</dd></div>
                <div><dt>Lykion Pelagos</dt><dd>+2</dd></div>
                <div><dt>Libykon Pelagos</dt><dd>+1</dd></div>
                <div><dt>Expert Helmsman</dt><dd>−1</dd></div>
              </dl>
            </figcaption>
          </figure>
          <ol class="encounter-guide-options">
            <li style:--option-color="var(--phase-storm-dark)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <span class="guide-piece guide-die" style="left:2%;top:27%;width:30%">{#each Array(9) as _, index}<i class:on={pips[5].includes(index)}></i>{/each}</span>
              <span class="guide-arrow" style="left:34.5%;top:36%">−</span>
              <span class="guide-piece guide-die" style="left:43%;top:27%;width:30%">{#each Array(9) as _, index}<i class:on={pips[2].includes(index)}></i>{/each}</span>
              <span class="guide-arrow" style="left:77%;top:36%">= 3</span>
            </div></div><h3>Roll</h3><div><p>Roll two dice and subtract the lower from the higher. Add one modifier for the water.</p></div></li>
            <li style:--option-color="var(--phase-storm-dark)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-token" src="/assets/tokens/damage.webp" alt="" style="left:0%;top:2%;width:36%">
              <img class="guide-piece guide-token" src="/assets/tokens/swept.webp" alt="" style="left:32%;top:44%;width:36%">
              <img class="guide-piece guide-token" src="/assets/tokens/damage-light.webp" alt="" style="left:64%;top:2%;width:36%">
            </div></div><h3>Draw</h3><div><p>Draw one token from the bowl for each point. Each token is damage or swept.</p></div></li>
            <li style:--option-color="var(--phase-storm-dark)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-token" src={`/assets/tokens/ship-${guideShip}.webp`} alt="" style="left:0%;top:16%;width:44%">
              <img class="guide-piece guide-token" src="/assets/tokens/damage-medium.webp" alt="" style="left:28%;top:58%;width:24%">
              <span class="guide-arrow" style="left:51%;top:36%">→</span>
              <img class="guide-piece guide-token" src="/assets/tokens/storm-no-direction.webp" alt="" style="left:64%;top:22%;width:36%">
            </div></div><h3>Load and sweep</h3><div><p>Load all damage onto your ship; move gifts to staging to make room. Then the storm sweeps you one sea for each swept token.</p></div></li>
          </ol>
          <p class="encounter-guide-note"><span>Heavy damage in all three middle slots <strong>shipwrecks</strong> your ship.</span></p>
        </div>
      {/if}
      {#if selectedPhase === 'oracle'}
        {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
        {@const otherShip = guideShip === 'red' ? 'green' : 'red'}
        {@const guidePalace = palaceById('enkomi')}
        {@const guideNode = gridNodeById(guidePalace.node)}
        {@const guideBounds = zoomedCloseupBounds(guidePalace, 1.5)}
        <div class="encounter-guide approach-guide oracle-guide" aria-label="Oracle phase guide">
          <figure class="encounter-guide-palace">
            <svg viewBox={`${guideBounds.x} ${guideBounds.y} ${guideBounds.width} ${guideBounds.height}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${heroNames[guideShip]}'s ship at the oracle palace ${guidePalace.name}`}>
              <image href={boardImage} width={boardSize.width} height={boardSize.height} />
              <image href={`/assets/tokens/ship-${guideShip}.webp`} x={guideNode.x + 34} y={guideNode.y - 20} width="68" height="68" />
            </svg>
            <figcaption>
              <p><strong>Oracle palaces carry the bird.</strong> After your encounter at one, like {guidePalace.name}, you may consult it once.</p>
              <div class="oracle-guide-cost">
                <img class="oracle-cost-bird" src="/assets/oracle-bird.webp" alt="">
                <p>Spend gifts worth <strong>3 Fame</strong>, then choose one.</p>
                <img class="oracle-cost-goat" src="/gifts-v2/082-front.webp" alt="Goat gift">
                <p>A <strong>Goat</strong> alone pays the full 3 Fame.</p>
              </div>
            </figcaption>
          </figure>
          <ol class="encounter-guide-options" style:--options={state.disableHelens ? 1 : 2}>
            <li style:--option-color="#b44041"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-card" src="/cards/theme/back.webp" alt="" style="left:16%;top:10%;height:80%;rotate:-8deg">
              <img class="guide-piece guide-card" src="/cards/theme/back.webp" alt="" style="left:20%;top:8%;height:80%;rotate:-3deg">
              <img class="guide-piece guide-card" src="/cards/theme/back.webp" alt="" style="left:24%;top:6%;height:80%;rotate:2deg">
              <img class="guide-piece guide-card" src="/cards/theme/007-diplomatic-marriage.webp" alt="" style="left:52%;top:4%;height:88%;rotate:7deg">
            </div></div><h3>Buy a Theme card</h3><div><p>Draw one from the Theme deck. A full hand is fine; discard down to seven after.</p></div></li>
            {#if !state.disableHelens}<li style:--option-color="var(--phase-helen)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-tower-piece" src="/assets/abundance.png" alt="" style="left:6%;top:6%;height:88%">
              <img class="guide-piece guide-gift" src="/assets/tokens/helen-back.webp" alt="" style="left:12%;top:40%;width:24%">
              <span class="guide-arrow" style="left:40%;top:36%">→</span>
              <img class="guide-piece guide-gift" src="/assets/tokens/helen-helen.webp" alt="" style="left:52%;top:10%;width:22%;rotate:-6deg">
              <img class="guide-piece guide-gift" src="/assets/tokens/helen-illusion.webp" alt="" style="left:58%;top:50%;width:22%;rotate:5deg">
              <span class="guide-blocked" style="left:78%;top:24%;width:21%">
                <img src={`/assets/tokens/ship-${otherShip}.webp`} alt="">
                <img class="guide-blocked-helen" src="/assets/tokens/helen-back.webp" alt="">
              </span>
            </div></div><h3>Look at a Helen</h3><div><p>Secretly look at one face-down Helen at any palace: the real Helen or an illusion?</p><p class="oracle-guide-limit">Helens aboard other players' ships are off-limits.</p></div></li>{/if}
          </ol>
          <p class="encounter-guide-note"><span>Not worth it this time? You may move on without consulting.</span></p>
        </div>
      {/if}
      {#if selectedPhase === 'hospitality'}
        {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
        {@const guidePalace = palaceById('paphos')}
        {@const guideNode = gridNodeById(guidePalace.node)}
        {@const guideBounds = zoomedCloseupBounds(guidePalace, 1.5)}
        <div class="encounter-guide approach-guide" aria-label="Encounter phase guide">
          <figure class="encounter-guide-palace">
            <svg viewBox={`${guideBounds.x} ${guideBounds.y} ${guideBounds.width} ${guideBounds.height}`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${heroNames[guideShip]}'s ship arrived at ${guidePalace.name}`}>
              <image href={boardImage} width={boardSize.width} height={boardSize.height} />
              <image href={`/assets/tokens/ship-${guideShip}.webp`} x={guideNode.x - 100} y={guideNode.y - 34} width="68" height="68" />
            </svg>
            <figcaption>
              <p><strong>Arrive at a palace.</strong> Choose one approach. The palace's rank sets the stakes.</p>
              <ol class="guide-ranks" aria-label="Palace ranks">{#each [2,3,4] as rank}<li class:current-rank={rank === guidePalace.rank} style:--rank-scale={0.72 + (rank - 2) * 0.14}><span class="guide-tower" title={`Rank ${rank}`}><img src="/assets/abundance.png" alt=""><b>{rank}</b></span></li>{/each}</ol>
            </figcaption>
          </figure>
          <ol class="encounter-guide-options">
            <li style:--option-color="var(--phase-hosting)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-card" src="/cards/hospitality/014-great-harvest.webp" alt="" style="left:14%;top:6%;height:88%;rotate:-5deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/002-back.webp" alt="" style="left:55%;top:4%;width:24%;rotate:6deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/004-front.webp" alt="" style="left:70%;top:36%;width:24%;rotate:-4deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/025-back.webp" alt="" style="left:52%;top:62%;width:24%;rotate:3deg">
            </div></div><h3>Hospitality</h3><div><p>Draw a Hospitality card and follow it. Most give gifts based on rank.</p><small>Only at palaces you have not visited or allied.</small></div></li>
            <li style:--option-color="var(--phase-diplomacy)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-gift" src="/gifts-v2/038-front.webp" alt="" style="left:2%;top:4%;width:22%;rotate:-8deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/040-front.webp" alt="" style="left:8%;top:38%;width:22%;rotate:5deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/036-front.webp" alt="" style="left:2%;top:71%;width:22%;rotate:-3deg">
              <img class="guide-piece guide-card" src="/cards/theme/005-military-aid.webp" alt="" style="left:31%;top:4%;height:92%;rotate:3deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/025-back.webp" alt="" style="left:74%;top:10%;width:22%;rotate:7deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/031-front.webp" alt="" style="left:76%;top:42%;width:22%;rotate:-6deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/028-front.webp" alt="" style="left:72%;top:73%;width:22%;rotate:4deg">
            </div></div><h3>Diplomacy</h3><div><p>Offer gold-ringed gifts (+1 per 3 Fame) and roll; Military Aid lets Military gifts count too. Beat twice the rank ({guidePalace.rank * 2} here) to ally.</p><small>Not at sacked or allied palaces.</small></div></li>
            <li style:--option-color="var(--phase-sack)"><div class="guide-scene" aria-hidden="true"><div class="guide-stage">
              <img class="guide-piece guide-city" src="/assets/sackedcity.png" alt="" style="left:22%;top:10%;width:56%">
              <img class="guide-piece guide-gift" src="/gifts-v2/013-back.webp" alt="" style="left:2%;top:4%;width:22%;rotate:-10deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/017-back.webp" alt="" style="left:0%;top:60%;width:22%;rotate:6deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/019-back.webp" alt="" style="left:76%;top:2%;width:22%;rotate:8deg">
              <img class="guide-piece guide-gift" src="/gifts-v2/034-back.webp" alt="" style="left:78%;top:58%;width:22%;rotate:-5deg">
            </div></div><h3>Sack palace</h3><div><p>Roll the dice, +1 per Sea Peoples aboard. Beat twice the rank plus its defenders to take three times the rank in gifts; fall short and take damage for the difference.</p><small>Not at sacked palaces.</small></div></li>
          </ol>
          <p class="encounter-guide-note"><span>Allied here? You may <strong>stay outside</strong>, but staying outside or at sea means <strong>missing your encounter</strong>.</span></p>
        </div>
      {/if}
      {#if selectedPhase === 'end'}
        {@const guideShip = ['blue','green','red','yellow','purple','olive','wine'].includes(selectedShip) ? selectedShip : 'blue'}
        {@const guideDamage = [{slot:'gift-1',image:'damage-light'},{slot:'gift-2',image:'damage-medium'},{slot:'gift-4',image:'damage'},{slot:'gift-5',image:'damage'}]}
        {@const wreckSlot = shipSlots.find(slot => slot.id === 'gift-6')}
        <div class="repair-guide" aria-label="Repair phase guide">
          <figure class="repair-guide-ship">
            <figcaption><strong>One free repair</strong> at an unsacked palace.</figcaption>
            <div class="repair-guide-frame"><div class="repair-guide-sheet">
              <img src={`/assets/ship-sheets/${guideShip}.webp?v=19`} alt={`Damaged ${guideShip} ship`}>
              {#each guideDamage as damage}{@const slot = shipSlots.find(item => item.id === damage.slot)}<img class="repair-guide-token" src={`/assets/tokens/${damage.image}.webp`} alt="" style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`}>{/each}
              <span class="repair-guide-wreck" style:left={`${wreckSlot.x / shipSize.width * 100}%`} style:top={`${wreckSlot.y / shipSize.height * 100}%`} title="A third heavy damage here wrecks the ship">!</span>
            </div></div>
          </figure>
          <dl class="repair-guide-tokens">
            <div><dt><img src="/assets/tokens/damage.webp" alt="">Heavy</dt><dd>Three in the middle <b class="repair-guide-mark">!</b> wreck you.</dd></div>
            <div><dt><img src="/assets/tokens/damage-medium.webp" alt="">Medium</dt><dd>Blocks a hold.</dd></div>
            <div><dt><img src="/assets/tokens/damage-light.webp" alt="">Light</dt><dd>Light hold only.</dd></div>
            <div><dt><img src="/assets/tokens/swept.webp" alt="">Swept</dt><dd>Moves you one sea.</dd></div>
          </dl>
          <figure class="repair-guide-delay">
            <img src="/cards/voyage/delay.webp" alt="Delay card">
            <figcaption><strong>Delay:</strong> one more repair, one fewer voyage card.</figcaption>
          </figure>
          <p class="repair-guide-note"><span>Tokens are two-sided.</span></p>
        </div>
      {/if}
    </section>
  </div>
{/snippet}
{@render phaseDetails()}

<style>
.deck-detail-layout{grid-area:board;position:relative;min-height:0;--close-width:max(38px, calc(var(--ship-width) - var(--deck-width) - 8px));--cutout-width:0px;--cutout-height:0px}
.deck-detail{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;padding:0 0 var(--cutout-height);background:var(--detail-border);text-align:center;clip-path:polygon(0 0,100% 0,100% calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) 100%,0 100%)}
.deck-detail::before{content:"";position:absolute;z-index:0;inset:7px;background:var(--paper);clip-path:polygon(0 0,100% 0,100% calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) calc(100% - var(--cutout-height)),calc(100% - var(--cutout-width)) 100%,0 100%)}
.deck-detail h2,.deck-detail p{position:relative;color:var(--detail-color)}
.deck-detail h2{margin:0 0 12px}
.deck-detail p{margin:0}
@media (max-width:700px){.deck-detail-layout{--close-width:max(38px,var(--ship-width))}}
.phase-detail{padding-top:var(--status-bar-height)}
.phase-detail.no-bar{padding-top:7px}
.phase-detail.no-bar .helen-guide{top:7px}
:global(main.hide-island-borders) .phase-detail.no-bar{padding-top:0}
.phase-detail-bar{position:absolute;z-index:1;inset:7px 7px auto;display:grid;grid-template-columns:1fr auto 1fr;align-items:stretch;height:calc(var(--status-bar-height) - 14px);border-bottom:7px solid var(--detail-color);box-sizing:content-box;background:var(--detail-border);font:bold 16px Georgia,serif}
.deck-detail .phase-detail-bar h2{grid-column:2;align-self:center;margin:0;color:var(--detail-ink);font:inherit;text-shadow:var(--detail-shadow,none)}
.deck-detail:has(:global(.year-guide)){justify-content:stretch}
.deck-detail:has(.voyage-guide-scroll){justify-content:stretch;padding-top:7px;padding-bottom:7px}
/* With island borders off, the paper covers the colored frame. */
:global(main.hide-island-borders) .deck-detail::before{inset:0}
:global(main.hide-island-borders) .phase-detail-bar{inset:0 0 auto;height:calc(var(--status-bar-height) - 7px)}
:global(main.hide-island-borders) .deck-detail:has(.voyage-guide-scroll){padding-top:0;padding-bottom:0}
:global(main.hide-island-borders) .voyage-guide-scroll{margin:0}
:global(main.hide-island-borders) .voyage-guide-scroll .voyage-guide-map{margin:0 calc(clamp(6px,1.2vh,12px) - 7px - clamp(10px,1.6vw,22px)) 0 0;border:2px solid #000}
.voyage-guide-scroll{position:relative;z-index:1;flex:1;align-self:stretch;display:flex;min-height:0;margin:0 7px;overflow:hidden}
.voyage-guide-scroll>.voyage-guide{flex:1;width:auto;height:100%;padding-block:clamp(6px,1.2vh,12px)}
.voyage-guide-scroll>.voyage-guide{grid-template-columns:minmax(0,.7fr) minmax(0,1.3fr);grid-template-rows:minmax(0,1fr) auto auto;grid-template-areas:"card map" "card legend" "stages stages";align-items:stretch;row-gap:clamp(6px,1vh,12px);font-size:clamp(11px,min(1vw,1.7vh),15px)}
.voyage-guide-scroll .voyage-guide-card{grid-area:card;display:flex;flex-direction:column;gap:clamp(4px,.8vh,10px);min-height:0}
.voyage-guide-scroll .voyage-guide-card{container-type:inline-size;overflow:hidden}
.voyage-guide-scroll .voyage-guide-card>div.voyage-guide-card-row{position:static;display:flex;flex:0 1 min(36vh,calc((100cqw - 6px) / 1.08));gap:6px;justify-content:center;width:auto;min-height:70px;margin:0}
.voyage-guide-main-card{position:relative;flex:none;height:100%;aspect-ratio:5/7}
.voyage-guide-scroll .voyage-guide-main-card img{width:100%;height:100%}
/* The key follows the Sequence of Play aid: a header bar, then square swatches with a label and an italic note. */
.voyage-guide-key{flex:none;font-family:Georgia,serif}
.voyage-guide-key h3{margin:0 0 .45em;padding:.2em .6em;background:var(--detail-color);color:var(--detail-ink,#fff);font:normal 1.1em Georgia,serif;letter-spacing:.06em;text-transform:uppercase}
.voyage-guide-scroll .voyage-guide-card .voyage-guide-key ol{display:grid;gap:.35em;margin:0;padding:0 .6em;list-style:none}
.voyage-guide-key li{display:grid;grid-template-columns:auto auto minmax(0,1fr);align-items:baseline;column-gap:.6em}
.voyage-guide-card .voyage-guide-key li+li{margin-top:0}
.voyage-guide-key b{display:grid;place-items:center;width:1.25em;height:1.25em;background:var(--detail-color);color:var(--detail-ink,#fff);font-size:.85em;line-height:1}
.voyage-guide-key i{font-style:normal;font-size:1.05em}
.voyage-guide-key em{font-size:.85em;opacity:.8}
.voyage-guide-steps b{width:.8em;height:.8em;font-size:1em}
.voyage-guide-scroll .voyage-guide-seasons{display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:6px;margin:0;height:100%;min-height:0}
.voyage-guide-scroll .voyage-guide-seasons img{display:block;height:100%;min-height:0;width:auto;aspect-ratio:5/7}
.deck-detail .voyage-guide-scroll .voyage-guide-seasons-note{margin:0}
.voyage-guide-scroll .voyage-guide-map{grid-area:map;min-height:0;min-width:0;margin:calc(-1 * clamp(6px,1.2vh,12px)) calc(-7px - clamp(10px,1.6vw,22px)) 0 0;border-left:7px solid var(--detail-color);border-bottom:7px solid var(--detail-color)}
.voyage-guide-scroll .voyage-guide-map svg{display:block;width:100%;height:100%;max-height:none;margin:0;border:0}
.voyage-guide-scroll .voyage-guide-legend{grid-area:legend;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(6px,1vw,14px);align-self:start}
.deck-detail .voyage-guide-scroll .voyage-guide-legend p{margin:0}
.voyage-guide-scroll .voyage-guide-stages{grid-area:stages}
.voyage-guide-stages{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(6px,1vw,14px);margin:0;padding:0;list-style:none;font-size:.92em}
.voyage-guide-stages li{min-width:0;padding:clamp(5px,.7vw,9px) clamp(7px,.9vw,12px);border-left:6px solid var(--option-color);background:color-mix(in srgb,var(--option-color) 9%,transparent)}
/* The tracker step under the pointer: its part of the guide stands out and pulses once. */
.voyage-guide.has-focus .voyage-guide-stages li{transition:opacity .2s,background-color .2s;opacity:.55}
.voyage-guide.has-focus .voyage-guide-stages li.focus{opacity:1;background:color-mix(in srgb,var(--option-color) 24%,transparent);outline:2px solid var(--option-color);animation:voyage-guide-focus .45s ease-out}
.voyage-guide.has-focus:has(.voyage-guide-card.focus) .voyage-guide-stages li:nth-child(1){opacity:1}
.voyage-guide-steps{transition:background-color .2s}
.voyage-guide-steps.focus{background:color-mix(in srgb,var(--detail-color) 24%,transparent);outline:2px solid var(--detail-color);animation:voyage-guide-focus .45s ease-out}
.voyage-guide-steps ol{padding-bottom:.35em}
@keyframes voyage-guide-focus{from{transform:scale(1.04);filter:brightness(1.25)}}
@media (prefers-reduced-motion:reduce){.voyage-guide-stages li.focus,.voyage-guide-steps.focus{animation:none}}
.voyage-guide-stages h3{margin:0 0 2px;color:var(--option-color);font:bold 1.05em Georgia,serif}
.voyage-guide-stages h3 small{font:normal .78em Georgia,serif;font-style:italic;opacity:.75}
.deck-detail .voyage-guide-stages p{margin:0;color:inherit}
.voyage-guide-stages strong{color:var(--option-color)}
.voyage-guide-draws{margin:4px 0;border-collapse:collapse;font-variant-numeric:tabular-nums}
.voyage-guide-draws th,.voyage-guide-draws td{padding:1px 7px;border:1px solid color-mix(in srgb,var(--option-color) 35%,transparent);text-align:center}
.voyage-guide-draws th{color:var(--option-color);text-align:left}
.voyage-guide-draws tr+tr td{font-weight:bold;color:var(--option-color)}
@media (max-width:700px){.voyage-guide-stages{grid-template-columns:1fr}}
.voyage-guide{position:relative;display:grid;grid-template-columns:minmax(0,.75fr) minmax(0,1.5fr) minmax(0,.75fr);align-items:start;gap:clamp(10px,1.6vw,22px);width:min(100%,1400px);box-sizing:border-box;padding:0 calc(7px + clamp(10px,1.6vw,22px));min-height:0;color:#3a2418;font-size:clamp(11px,1.05vw,15px);line-height:1.3;text-align:left}
.voyage-guide figure{margin:0;min-width:0}
.voyage-guide strong{color:var(--detail-color)}
.voyage-guide-card>div{position:relative;width:min(100%,130px,calc(20vh * .714));margin:0 auto}
.voyage-guide-card img{display:block;width:100%;box-shadow:0 3px 8px #0005}
.voyage-guide-card span,.voyage-guide-card li::marker{font-weight:bold}
.voyage-guide-card span{position:absolute;display:grid;place-items:center;width:1.7em;height:1.7em;transform:translate(-50%,-50%);border:2px solid #fff3e1;border-radius:50%;background:var(--detail-color);color:var(--detail-ink,#fff);font-size:.9em}
.voyage-guide-card ol{margin:10px 0 0;padding-left:1.3em}
.voyage-guide-card .voyage-guide-intro{margin:0 0 10px}
.voyage-guide-card li+li{margin-top:4px}
.voyage-guide-card li::marker{color:var(--detail-color)}
.voyage-guide-map svg{display:block;width:auto;max-width:100%;max-height:64vh;margin:0 auto;object-fit:contain;border:4px solid var(--detail-color);box-sizing:border-box}
.voyage-guide-map figcaption{margin-top:6px;text-align:center}
.voyage-guide-reach{fill:var(--route-color);fill-opacity:.65;stroke:color-mix(in srgb,var(--route-color),white 65%);stroke-width:2}
.voyage-guide-deck{min-width:0;text-align:right}
.deck-detail .voyage-guide-deck h2{margin:0 0 6px}
.voyage-guide-deck figure{width:min(50%,70px);margin:0 0 8px auto}
.voyage-guide-deck figcaption{margin:0 0 4px;color:var(--detail-color);font-weight:bold;font-size:1.15em;text-align:center;font-variant-numeric:tabular-nums}
.voyage-guide-deck sup,.voyage-guide-deck sub{font-size:.85em}
.voyage-guide-deck figure img{display:block;width:100%;box-shadow:0 2px 5px #0004}
.deck-detail .voyage-guide-deck p{margin:0;color:inherit}
.voyage-guide-seasons{display:flex;justify-content:center;gap:clamp(6px,1vw,14px);margin-top:10px}
.voyage-guide-seasons figure{flex:1 1 0;min-width:0;max-width:min(122px,calc(20vh * .714));margin:0}
.voyage-guide-seasons img{display:block;width:100%;height:auto;box-shadow:0 1px 4px #0004}
.voyage-guide-seasons figcaption{margin-top:3px;font-size:.85em;text-align:center;text-transform:capitalize}
.deck-detail .voyage-guide-seasons-note{margin-top:10px;font-size:.9em;font-style:italic}
.voyage-guide-thebes{margin:0}
.voyage-guide-thebes h3{margin:0 0 4px;color:var(--detail-color);font:bold 1.15em Georgia,serif}
.voyage-guide-thebes svg{display:block;width:100%;max-height:40vh;object-fit:contain;height:auto;margin:0 0 6px auto;border:3px solid var(--detail-color);box-sizing:border-box}
.deck-detail .voyage-guide-thebes p{margin:0;color:inherit}
.voyage-guide-badge circle{fill:var(--route-color);stroke:#fff3e1;stroke-width:4}
.voyage-guide-badge text{fill:#fff3e1;font:bold 26px Georgia,serif;text-anchor:middle;dominant-baseline:central}
.voyage-guide-legend{min-width:0;align-self:center}
.voyage-guide-legend h3{margin:0 0 8px;color:var(--detail-color);font:bold 1.2em Georgia,serif}
.deck-detail .voyage-guide-legend p{margin:0 0 10px;padding-left:10px;border-left:6px solid var(--route-color,var(--detail-color));color:inherit}
.voyage-guide-legend-item strong:first-child{color:var(--route-color,var(--detail-color))}
.voyage-guide-thebes-route{stroke:var(--route-color);stroke-width:6;stroke-dasharray:10 7;stroke-linecap:round}
.voyage-guide-thebes-palace{fill:none;stroke:var(--detail-color);stroke-width:6}
@media (max-width:700px){.voyage-guide{grid-template-columns:1fr 1fr;font-size:11px}}
@media (max-width:700px){.voyage-guide-map{grid-column:1/-1;order:-1}}
.arrival-guide{position:relative;display:grid;grid-template-columns:minmax(0,.85fr) minmax(0,.85fr) minmax(0,1.3fr);align-items:center;gap:clamp(12px,2.4vw,32px);width:min(96%,1150px);min-height:0;margin-top:8px;color:#3a2418;font-size:clamp(11px,1.15vw,15px);line-height:1.3;text-align:left}
.arrival-guide figure{margin:0;min-width:0}
.arrival-guide strong{color:var(--detail-color)}
.arrival-guide-map svg{display:block;width:100%;aspect-ratio:46/53;max-height:min(44vh,420px);border:4px solid var(--detail-color);box-sizing:border-box}
.arrival-guide-map figcaption{margin-top:8px}
.arrival-guide-sea{fill:#fff3e1;fill-opacity:.45;stroke:var(--detail-color);stroke-width:4;stroke-dasharray:10 6}
.arrival-guide-route-outline{fill:none;stroke:#171717;stroke-width:14;stroke-linejoin:round;stroke-linecap:round;opacity:.6}
.arrival-guide-route{fill:none;stroke:var(--route-color);stroke-width:8;stroke-linejoin:round;stroke-linecap:round}
.arrival-guide-start{fill:var(--route-color);stroke:#171717;stroke-width:4}
.arrival-guide-chart{min-width:0}
.arrival-guide-badge circle{fill:var(--detail-color);stroke:#fff3e1;stroke-width:4}
.arrival-guide-badge text{fill:#fff3e1;font:bold 26px Georgia,serif;text-anchor:middle;dominant-baseline:central}
.arrival-guide-number{display:inline-grid;place-items:center;width:1.45em;height:1.45em;margin-right:6px;border-radius:50%;background:var(--detail-color);color:#fff3e1;font-weight:bold;font-size:.85em}
.arrival-guide-chart .seas-traveled-title{margin-top:0;font:inherit;font-weight:bold;font-size:1.1em}
.arrival-guide .arrival-calculation{font:inherit}
.arrival-guide .arrival-calculation .total dd{font-size:1.4em;color:var(--detail-color)}
.arrival-guide-chart ul{margin:12px 0 0;padding-left:1.1em}
.arrival-guide-chart li+li{margin-top:4px}
.arrival-guide-cards{min-width:0}
.deck-detail .arrival-guide-cards h2{margin:0 0 8px;text-align:right}
.arrival-guide-card-grid{display:grid;grid-template-columns:repeat(4,1fr);align-items:end;gap:clamp(4px,.6vw,8px)}
.arrival-guide-deck{margin:0;padding-right:clamp(4px,.6vw,8px);border-right:2px dashed color-mix(in srgb,var(--detail-color) 45%,transparent)}
.arrival-guide-deck figcaption{margin:0 0 4px;color:var(--detail-color);font-weight:bold;font-size:1.15em;text-align:center;font-variant-numeric:tabular-nums}
.arrival-guide-deck sup,.arrival-guide-deck sub{font-size:.85em}
.arrival-guide-card-grid img{display:block;width:100%;border-radius:4%;box-shadow:0 2px 5px #0004}
.deck-detail .arrival-guide-cards p{margin:10px 0 0;color:inherit}
@media (max-width:700px){.arrival-guide{grid-template-columns:1fr 1fr;font-size:11px}}
@media (max-width:700px){.arrival-guide-map{display:none}}
.encounter-guide.oracle-guide strong{color:color-mix(in srgb,var(--detail-color) 55%,#0b2f38)}
.oracle-guide-cost{display:flex;align-items:center;gap:10px;margin:0 0 10px}
.deck-detail .oracle-guide-cost{color:inherit}
.oracle-guide-cost img{width:clamp(36px,4.5vw,60px);height:auto}
.deck-detail:has(.helen-guide){justify-content:flex-start}
.helen-guide{--helen-piece:clamp(56px,6.2vw,104px);position:absolute;z-index:1;top:var(--status-bar-height);left:7px;right:7px;bottom:7px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);color:#3a2418;font-size:clamp(12px,1.15vw,16px);line-height:1.3;text-align:left}
.helen-guide figure{margin:0;min-width:0}
.helen-guide strong{color:var(--detail-color)}
.helen-guide-intro{display:flex;flex-direction:column;min-height:0;overflow:auto;border-right:7px solid var(--phase-helen)}
.helen-guide-art-wrap{position:relative;flex:1 1 0;min-height:120px}
.helen-guide-art{display:block;width:100%;height:100%;object-fit:cover;object-position:55% 40%}
.helen-guide-intro>figcaption{padding:clamp(10px,1.4vw,18px) clamp(12px,1.6vw,22px)}
.helen-guide-identities{position:absolute;top:0;bottom:0;left:0;width:26%;min-width:calc(var(--helen-piece) * 1.1);display:flex;flex-direction:column;justify-content:center;align-items:center;gap:clamp(12px,2.4vh,28px)}
.deck-detail-layout:has(.helen-guide){container-type:size}
.helen-guide-identities img{display:block;width:calc(min(78cqw, 125cqh, calc(100cqw - min(18cqw, 24cqh) - 12px)) * .115);margin:0 auto}
.helen-guide-identities img{filter:drop-shadow(0 2px 4px #0008)}
.helen-guide-token{position:relative;display:block}
.helen-guide-count{position:absolute;top:-4px;right:-8px;display:grid;place-items:center;min-width:1.9em;height:1.9em;padding:0 3px;box-sizing:border-box;border:2px solid #fff;border-radius:999px;background:var(--fame-color);color:#fff;font:700 .8rem/1 Arial,sans-serif}
.helen-guide-identities figcaption{margin-top:4px;color:#fff3e1;font-size:.95em;font-weight:bold;text-align:center;text-shadow:0 1px 3px #000}
.helen-guide-cases{container-type:size;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:repeat(4,minmax(0,1fr));min-height:0;margin:0 0 var(--cutout-height);padding:0;list-style:none}
.helen-guide-cases li{--helen-piece:min(15cqh,13cqw,104px);font-size:clamp(10px,min(1.15vw,3.3cqh),16px);display:grid;grid-template-columns:calc(var(--helen-piece) * 2.6 + 3em) minmax(0,1fr);align-items:center;gap:clamp(10px,1.6vw,24px);min-height:0;overflow:auto;scrollbar-width:none;padding:0 clamp(12px,1.6vw,22px)}
.helen-guide-cases li+li{border-top:7px solid var(--phase-helen)}
.helen-guide-cases li:nth-child(even){background:color-mix(in srgb,var(--detail-color) 7%,transparent)}
.helen-guide-scene{display:flex;align-items:center;justify-content:center;gap:.6em;padding:0 calc(var(--helen-piece) * .3) calc(var(--helen-piece) * .2) 0;color:var(--detail-color);font-size:1.6em;font-weight:bold}
.helen-guide-piece{position:relative;display:block;width:var(--helen-piece)}
.helen-guide-piece.lone-helen{width:calc(var(--helen-piece) * .87)}
.helen-guide-piece>img:first-child{display:block;width:100%;aspect-ratio:1;object-fit:contain}
.helen-guide-badge{position:absolute;right:-42%;bottom:-24%;width:87%;filter:drop-shadow(0 1px 2px #0007)}
.helen-guide-cases h3{margin:0 0 2px;color:var(--detail-color);font-size:1.05em}
.deck-detail .helen-guide-cases p{margin:0;color:inherit}
@media (max-width:1300px){.helen-guide{grid-template-columns:minmax(0,.75fr) minmax(0,1.25fr)}}
@media (max-width:700px){.helen-guide{grid-template-columns:1fr;font-size:11px;--helen-piece:44px}}
@media (max-width:700px){.helen-guide-intro{display:none}}
.encounter-guide{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);grid-template-rows:auto auto;align-items:center;gap:clamp(8px,1.6vw,20px) clamp(12px,2.4vw,32px);width:min(94%,1100px);max-height:100%;color:#3a2418;font-size:clamp(11px,1.15vw,15px);line-height:1.3;text-align:left}
.encounter-guide figure{margin:0;min-width:0}
.encounter-guide strong{color:var(--detail-color)}
.encounter-guide-palace svg{display:block;width:100%;aspect-ratio:3/2;border:4px solid var(--detail-color);box-sizing:border-box}
.encounter-guide-palace figcaption{margin-top:8px}
.encounter-guide-options{display:grid;gap:clamp(6px,1vw,12px);margin:0;padding:0;list-style:none}
.encounter-guide-options li{display:grid;grid-template-columns:clamp(40px,5vw,68px) 1fr;align-items:center;gap:clamp(8px,1vw,14px);padding:clamp(6px,.8vw,10px);border-left:7px solid var(--option-color);background:color-mix(in srgb,var(--option-color) 9%,transparent)}
.encounter-guide-options img{display:block;width:100%;aspect-ratio:1;object-fit:contain}
.encounter-guide-options img.encounter-guide-card{aspect-ratio:5/7;box-shadow:0 2px 5px #0004}
.encounter-guide-options h3{margin:0 0 2px;color:var(--option-color);font-size:1.08em}
.encounter-guide-options p{position:static;margin:0;color:inherit}
.encounter-guide-options small{display:block;margin-top:3px;font-size:.86em;font-style:italic;opacity:.8}
.deck-detail .encounter-guide-note{grid-column:1/-1;margin:0;color:inherit;text-align:center}
@media (max-width:700px){.encounter-guide{grid-template-columns:1fr;font-size:11px}}
@media (max-width:700px){.encounter-guide-palace{display:none}}
@media (max-width:700px){.encounter-guide-options small{display:none}}
.deck-detail:has(.approach-guide){justify-content:stretch;padding-bottom:7px}
.encounter-guide.approach-guide{z-index:1;flex:1;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(min-content,1.6fr) auto;gap:0;width:auto;min-height:0;max-height:none;margin:0 7px;align-items:stretch;font-size:clamp(12px,min(1.25vw,1.9vh),18px)}
.approach-guide .encounter-guide-palace{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);min-height:0;border-bottom:7px solid var(--detail-border)}
.approach-guide .encounter-guide-palace svg{contain:size;width:100%;height:100%;aspect-ratio:auto;border:0;border-right:7px solid var(--detail-border)}
.approach-guide .encounter-guide-palace figcaption{display:flex;flex-direction:column;gap:clamp(6px,1.4vh,14px);min-height:0;margin:0;padding:clamp(10px,1.6vw,26px)}
.approach-guide .encounter-guide-palace figcaption p{margin:0;color:inherit;font-size:1.12em;line-height:1.4}
.guide-ranks{display:flex;flex:1;overflow:hidden;align-items:flex-end;justify-content:space-evenly;gap:clamp(4px,1vw,14px);min-height:0;margin:0;padding:0;list-style:none}
.guide-ranks li{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;min-height:0}
.guide-tower{position:relative;display:block;height:calc(100% * var(--rank-scale));min-height:0;aspect-ratio:100/157}
.guide-tower img{display:block;width:100%;height:100%}
.guide-tower b{position:absolute;inset:38% 0 auto;color:#6f210a;font:bold clamp(12px,2.2vh,22px) Georgia,serif;text-align:center}
.guide-ranks .current-rank b{color:var(--detail-color)}
.approach-guide .encounter-guide-options{grid-template-columns:repeat(var(--options,3),minmax(0,1fr));grid-template-rows:minmax(56px,1fr) auto auto;gap:0;min-height:0}
.approach-guide .encounter-guide-options li{display:grid;grid-row:span 3;grid-template-rows:subgrid;grid-template-columns:minmax(0,1fr);justify-items:center;align-items:start;row-gap:0;background:color-mix(in srgb,var(--option-color) 9%,var(--paper));min-height:0;padding:clamp(10px,2vh,24px) clamp(10px,1.6vw,26px);overflow:hidden;border-left:7px solid var(--detail-border);text-align:center}
.approach-guide .encounter-guide-options li:first-child{border-left:0}
.guide-scene{display:flex;align-self:stretch;justify-self:stretch;min-height:48px;container-type:size}
.guide-stage{position:relative;width:min(100cqw,150cqh,420px);height:min(100cqh,66.7cqw,280px);margin:auto}
@media (max-height:760px){.approach-guide .encounter-guide-options small{display:none}}
.approach-guide .guide-piece{position:absolute;display:block;object-fit:contain}
.approach-guide .guide-card{width:auto;aspect-ratio:5/7;border-radius:4%}
.approach-guide .guide-gift{aspect-ratio:1;border-radius:50%}
.approach-guide .guide-city{aspect-ratio:378/357}
.approach-guide .guide-tower-piece{width:auto;aspect-ratio:100/157}
.approach-guide .guide-token{aspect-ratio:1}
.approach-guide .guide-piece.guide-die{display:grid;grid-template-columns:repeat(3,1fr);box-sizing:border-box;aspect-ratio:1;border:1px solid #b5a98f;border-radius:12%;background:#f9f3e4;box-shadow:inset 0 -3px #cbbca1}
.guide-die i{aspect-ratio:1;border-radius:50%;scale:.5}.guide-die i.on{background:#252525}
/* The storm frame is a gradient, so the dividers use its dark end. */
.storm-guide{--detail-border:var(--phase-storm-dark)}
.approach-guide .storm-guide-art{display:block;contain:size;width:100%;height:100%;object-fit:cover;border-right:7px solid var(--detail-border);box-sizing:border-box}
.storm-guide-modifiers{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:clamp(2px,.6vh,6px);margin:0;font-size:1.05em}
.storm-guide-modifiers div{display:flex;justify-content:space-between;gap:12px;padding:clamp(2px,.5vh,6px) 10px;background:color-mix(in srgb,var(--detail-color) 9%,transparent)}
.storm-guide-modifiers dt{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
@media (max-height:760px){.storm-guide-extra{display:none}}
.storm-guide-modifiers dd{margin:0;color:var(--detail-color);font-weight:bold;font-variant-numeric:tabular-nums}
.guide-arrow{position:absolute;color:var(--detail-color);font:bold clamp(18px,14cqh,56px)/1 Georgia,serif}
.guide-blocked{position:absolute;display:block;aspect-ratio:1}
.guide-blocked img{position:absolute;display:block;width:100%;aspect-ratio:1;inset:0}
.guide-blocked .guide-blocked-helen{width:55%;inset:auto -10% -10% auto;border-radius:50%}
.guide-blocked::before,.guide-blocked::after{content:"";position:absolute;z-index:1;left:-12%;top:50%;width:124%;height:9%;background:#b3261e;border-radius:4px;rotate:45deg}
.guide-blocked::after{rotate:-45deg}
.approach-guide .oracle-guide-cost{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:clamp(4px,1vh,12px) clamp(8px,1vw,14px);flex:none;margin:0;padding:0;background:none;border:0}
.approach-guide .oracle-guide-cost img{display:block;width:auto;height:clamp(26px,5.5vh,64px);aspect-ratio:1;object-fit:contain}
.encounter-guide.approach-guide.oracle-guide{grid-template-rows:minmax(min-content,1fr) minmax(min-content,1.6fr) auto}
.approach-guide.oracle-guide .encounter-guide-palace{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)}
.approach-guide.oracle-guide .encounter-guide-note span{font-size:min(1em,calc(100cqw / 34))}
@media (max-height:760px){.approach-guide .oracle-guide-cost{grid-template-columns:auto 1fr auto 1fr}}
@media (max-height:760px){.approach-guide .oracle-guide-cost img{height:clamp(24px,4.5vh,40px)}}
@media (max-height:760px){.approach-guide.oracle-guide .encounter-guide-palace figcaption{gap:6px;padding:10px 14px}}
.approach-guide .encounter-guide-options .oracle-guide-limit{margin-top:6px;color:#b3261e;font-weight:bold}
.approach-guide .oracle-guide-cost .oracle-cost-goat{border-radius:50%}
.approach-guide .oracle-guide-cost p{margin:0;color:inherit;font-size:1.05em}
.encounter-guide.approach-guide.oracle-guide strong{color:color-mix(in srgb,var(--detail-color) 55%,#0b2f38)}
.approach-guide .encounter-guide-options h3{letter-spacing:.04em;font-variant:small-caps}
.approach-guide .encounter-guide-options h3{align-self:end;margin:clamp(6px,1.4vh,16px) 0 6px;font-size:1.35em;line-height:1.15}
.approach-guide .encounter-guide-options small{margin-top:8px}
.approach-guide .encounter-guide-note{display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:46px;padding:0 12px;overflow:hidden;border-top:7px solid var(--detail-border);container-type:inline-size;white-space:nowrap}
.approach-guide .encounter-guide-note span{font-size:min(1em,calc(100cqw / 50))}
@media (max-width:700px){.approach-guide .encounter-guide-palace{display:none}}
@media (max-width:700px){.encounter-guide.approach-guide{grid-template-rows:minmax(0,1fr) auto}}
@media (max-width:700px){.guide-stage{width:min(100cqw,150cqh,180px)}}
.repair-guide{position:relative;display:grid;padding-bottom:clamp(0px,calc(820px - 100vh),40px);grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);grid-template-rows:auto auto;align-items:center;gap:clamp(10px,2vh,24px) clamp(8px,1.2vw,18px);width:min(90%,1250px);max-height:100%;color:#3a2418;font-size:clamp(12px,1.25vw,17px);line-height:1.3;text-align:left}
.repair-guide figure{margin:0;min-width:0}
.repair-guide strong{color:var(--detail-color)}
.repair-guide figcaption{margin-top:8px}
.repair-guide-sheet{position:relative}
.repair-guide-sheet{width:min(100%,calc((100vh - 300px) * 1.3125));margin:0 auto}
.repair-guide-sheet>img:first-child{display:block;width:100%}
.repair-guide-token{position:absolute;width:13.2%;transform:translate(-50%,-50%);filter:drop-shadow(0 2px 2px #0006)}
.repair-guide-wreck{position:absolute;display:grid;place-items:center;width:13.2%;aspect-ratio:1;transform:translate(-50%,-50%);box-sizing:border-box;border:3px dashed #b44041;border-radius:50%;background:#fcf8e7cc;color:#b44041;font:900 clamp(14px,2vw,26px)/1 Arial,sans-serif}
.repair-guide-tokens{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:clamp(8px,1.4vw,16px) clamp(8px,1.2vw,14px);margin:0}
.repair-guide-tokens>div{min-width:0}
.repair-guide-tokens dt{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;color:var(--detail-color);font-weight:700}
.repair-guide-tokens dt img{width:min(100%,clamp(40px,10vh,96px));aspect-ratio:1;object-fit:contain}
.repair-guide-tokens dd{margin:4px 0 0;font-size:.9em;text-align:center}
.repair-guide-tokens p{grid-column:1/-1;margin:0;padding-top:8px;border-top:1px solid color-mix(in srgb,var(--detail-color) 35%,transparent);color:inherit;font-size:.88em;font-style:italic}
.repair-guide-mark{color:#b44041}
.repair-guide-ship{grid-row:1/3;align-self:stretch;display:flex;flex-direction:column;justify-content:space-between}
.deck-detail .repair-guide-ship figcaption{margin:0 0 8px}
.repair-guide-delay{display:grid;grid-template-columns:minmax(0,.75fr) minmax(0,1fr);align-items:start;gap:clamp(10px,1.6vw,22px)}
.deck-detail .repair-guide-delay figcaption{margin:0}
.repair-guide-delay img{max-height:min(30vh,calc(100vh - 470px));object-fit:contain;display:block;width:100%;border-radius:4%;box-shadow:0 3px 8px #0004}
@media (max-width:700px){.repair-guide{grid-template-columns:1fr 1fr;font-size:11px}}
@media (max-width:700px){.repair-guide-ship{grid-column:1/-1;display:grid;grid-template-columns:1.3fr 1fr;gap:8px;align-items:center}}
@media (max-width:700px){.repair-guide-delay{display:grid;grid-template-columns:.7fr 1fr;gap:6px;align-items:center}}
@media (max-width:700px){.repair-guide-tokens dd{display:none}}
.deck-detail:has(.repair-guide){justify-content:stretch;padding-bottom:7px}
.deck-detail .repair-guide{z-index:1;flex:1;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr) auto;gap:0;width:auto;min-height:0;max-height:none;margin:0 7px;padding:0;align-items:stretch;font-size:clamp(12px,min(1.25vw,1.9vh),18px)}
.deck-detail .repair-guide-ship{grid-row:1/3;display:flex;flex-direction:column;justify-content:flex-start;min-height:0;padding:clamp(10px,1.6vw,24px);border-right:7px solid var(--detail-border)}
.deck-detail .repair-guide-ship figcaption{margin:0 0 clamp(6px,1.4vh,14px);font-size:1.2em}
.repair-guide-frame{flex:1;display:flex;min-height:0;container-type:size}
.deck-detail .repair-guide-sheet{width:min(100cqw,131.25cqh);margin:auto}
.repair-guide-token{filter:none}
.deck-detail .repair-guide-tokens{grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:minmax(0,1fr) auto;gap:0;min-height:0;border-bottom:7px solid var(--detail-border)}
.deck-detail .repair-guide-tokens dt{align-self:end;font-size:.95em}
.deck-detail .repair-guide-tokens dd{align-self:start}
.deck-detail .repair-guide-tokens>div{display:grid;grid-row:span 2;grid-template-rows:subgrid;justify-items:center;row-gap:0;min-height:0;padding:clamp(6px,1vw,14px) clamp(2px,.6vw,14px);overflow:hidden}
.deck-detail .repair-guide-tokens dt img{width:min(100%,clamp(36px,13vh,140px))}
.deck-detail .repair-guide-tokens dd{min-height:3.9em}
.deck-detail .repair-guide-delay{grid-template-columns:minmax(0,.8fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);align-items:center;min-height:0;padding:clamp(10px,1.6vw,24px);overflow:hidden}
.deck-detail .repair-guide-delay img{align-self:stretch;height:100%;min-height:0;width:100%;object-fit:contain;margin:auto;box-shadow:none;border-radius:0}
.deck-detail .repair-guide-delay figcaption{font-size:1.1em}
.repair-guide-note{grid-column:1/-1;display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:46px;margin:0;padding:0 12px;overflow:hidden;border-top:7px solid var(--detail-border);container-type:inline-size;white-space:nowrap;font-style:italic}
.deck-detail .repair-guide-note{color:inherit}
.repair-guide-note span{font-size:min(1em,calc(100cqw / 36))}
@media (max-width:700px){.deck-detail .repair-guide{grid-template-columns:1fr;grid-template-rows:minmax(0,1.2fr) auto minmax(0,1fr) auto}}
@media (max-width:700px){.deck-detail .repair-guide-ship{grid-row:auto;border-right:0;border-bottom:7px solid var(--detail-border)}}
.arrival-calculation{width:100%;display:grid;gap:7px;margin:14px 0 0;font:18px/1.3 Arial,sans-serif}
.seas-traveled-title + .arrival-calculation{margin-top:6px}
.arrival-calculation div{display:flex;justify-content:space-between;gap:12px}
.arrival-calculation dt{min-width:0}
.arrival-calculation dd{margin:0;font-weight:bold;font-variant-numeric:tabular-nums}
.arrival-calculation .total{border-top:1px solid #ab9b7c;padding-top:9px;font-weight:bold}
.arrival-calculation .total dd{font-size:22px}
</style>
