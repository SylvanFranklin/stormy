<script>
  import BotLabel from './BotLabel.svelte';
  import ShipFameToken from './ShipFameToken.svelte';
  import { fameTokens } from './trial-spoils.ts';
  let { handsView = $bindable(), shipPreview = $bindable(), shipSheetWidth = $bindable(), selectingPayment, previewShip = $bindable(), selectedShip, state, shipHelenImage, paymentAllowsStaging, shipSlots, activeGift, canMoveGift, shipSize, visiblePreviewCargo, flipBadge, giftLabel, cyclingLightGifts, canStackGifts, canRepairWithRope, hostagePayment, waylaidEligibleGift, diplomacyPayment, diplomacyGiftWithAlliance, activeAllianceCards, onreturn, onoptions, soldierPayment, isPalaceSoldier, untimelyCard, untimelyLossGift, expertCard, watchingParis, watchingHospitality, watchingRepair, repairPending, isRepairTarget, seaRepairOwn, seaRepair, untimelySelection, draggingGift, teukrosCard, teukrosOptions, startPointerDrag, giftImage, updatePointerDrag, finishPointerDrag, shipGiftClick, showStaging, canFlipDamage, heroNames, playerFame, insideSelection = $bindable(), cardImage, insideTargetPending = $bindable(), trickeryCard = $bindable(), insideCard, status, send, displayedShipCargo, lightGiftByShip } = $props();
</script>

<div class="ship-panel" class:showing-hands={handsView}>
        <div class="ship-nav">
          {#if !watchingParis}<button class="return-to-map progress-cue" onclick={onreturn}>Return to map (s)</button>{/if}
          <button class="ship-options progress-cue" onclick={onoptions}>Game settings</button>
        </div>
        {#if !handsView}
        <div class="ship-layout">
          <div class="ship-sheet" bind:this={shipPreview} bind:clientWidth={shipSheetWidth} data-gift-drop={selectingPayment && previewShip === selectedShip ? 'payment-ship' : undefined}>
            <img class="sheet" src="/assets/ship-sheets/{previewShip}.webp?v=19" alt={`${previewShip} player ship sheet`} draggable="false">
            <BotLabel lobby={state.lobby} color={previewShip} sheet />
            <ShipFameToken color={previewShip} tokens={fameTokens(state.game, previewShip)} interactive />
            {#if state.game?.helens?.some(token => token.owner === previewShip)}<img class="ship-helen" class:helen-unwilling={state.game?.helenWilling === false} src={shipHelenImage(previewShip)} alt="Helen on your ship" draggable="false">{/if}
            {#each (selectingPayment && !paymentAllowsStaging) || previewShip !== selectedShip ? [] : shipSlots as slot}
              <button class="ship-slot" class:helen-slot={slot.type === 'helen'} class:target={activeGift && canMoveGift(activeGift,slot.id)} style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`} aria-label={`Cargo drop target ${slot.id}`} tabindex="-1" data-gift-drop={slot.id}></button>
            {/each}
            {#each visiblePreviewCargo.filter(gift => shipSlots.some(slot => slot.id === gift.slot)) as gift (gift.id)}
              {@const slot = shipSlots.find(slot => slot.id === gift.slot)}
              <button data-gift-id={gift.id} data-flip={flipBadge(gift,true)} title={`${giftLabel(gift)}${gift.slot === 'gift-1' && cyclingLightGifts ? '; click to cycle light gifts' : ''}${previewShip === selectedShip && (selectingPayment || showStaging) ? `; shift-click to move to ${selectingPayment ? 'payment' : 'staging'}` : ''}`} class:stack-target={activeGift && (canStackGifts(activeGift,gift) || canRepairWithRope(activeGift,gift))} disabled={(hostagePayment && !waylaidEligibleGift(gift)) || (diplomacyPayment && !diplomacyGiftWithAlliance(gift,activeAllianceCards)) || (soldierPayment && !isPalaceSoldier(gift)) || (untimelyCard && !untimelyLossGift(gift) && !expertCard(gift)) || (!expertCard(gift) && !(untimelyCard && untimelyLossGift(gift)) && !(gift.slot === 'gift-1' && cyclingLightGifts) && (watchingParis || watchingHospitality || watchingRepair || previewShip !== selectedShip))} class="ship-gift" class:repair-target={previewShip === selectedShip && (repairPending && isRepairTarget(gift) || seaRepairOwn && seaRepair.remaining > 0 && gift.kind === 'damage' && gift.slot)} class:untimely-selected={untimelySelection?.ship === previewShip && untimelySelection.id === gift.id} class:helen-slot={slot.type === 'helen'} style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`} class:drag-source={draggingGift === gift.id} data-press-ignore onpointerdown={(event) => { if (previewShip === selectedShip) { const option=teukrosCard && teukrosOptions.find(item=>item.source==='ship' && item.rootId===gift.id); if (option) startPointerDrag(event,'teukros',{option,src:giftImage(option.gift)}); else if (!teukrosCard) startPointerDrag(event,'gift',{id:gift.id,src:giftImage(gift)}); } }} onpointermove={updatePointerDrag} onpointerup={finishPointerDrag} onpointercancel={(event) => finishPointerDrag(event,true)} onclick={(event) => shipGiftClick(event,gift)} data-gift-drop={previewShip === selectedShip ? (selectingPayment ? 'payment-ship' : slot.id) : undefined} aria-label={expertCard(gift) ? `${giftLabel(gift)}; click to view hospitality card` : gift.slot === 'gift-1' && cyclingLightGifts ? `${giftLabel(gift)}; click to cycle light gifts${previewShip === selectedShip ? '; drag to move' : ''}` : (isRepairTarget(gift) && repairPending || seaRepairOwn && seaRepair.remaining > 0 && gift.kind === 'damage' && gift.slot) && previewShip === selectedShip ? `${giftLabel(gift)}; click to remove` : gift.kind === 'damage' ? (canFlipDamage(state.game,gift,selectedShip) ? 'Damage token; click to flip' : 'Damage token') : gift.components ? `${giftLabel(gift)}; drag to staging to separate` : (state.game?.phase === 'paris' && state.game.startingGiftIds?.includes(gift.id) || state.game?.encounter?.portPending && state.game.encounter.drawnGiftIds?.includes(gift.id)) ? `${giftLabel(gift)}; click to flip` : giftLabel(gift)}><img src={giftImage(gift)} alt="" draggable="false"></button>
            {/each}
          </div>
        </div>
        {/if}
        <nav class="ship-picker" class:hands-picker={handsView} aria-label="Preview player ships">
          {#if handsView || !watchingParis}
          {#each [selectedShip, ...Object.keys(state.game?.players || {}).filter(color => color !== selectedShip)].sort((a, b) => playerFame(state, b) - playerFame(state, a)) as color (color)}
            {@const shipCargo = state.game?.players?.[color]?.cargo || []}
            {@const fame = playerFame(state, color)}
            <div class="picker-row">
              {#if handsView}
                <div class="player-hands" aria-label={`Face-down cards for ${heroNames[color] || color}`}>
                  {#each ['voyage', 'theme'] as kind}
                    {@const handPlayer = state.game?.players?.[color]}
                    {@const count = handPlayer?.[`${kind}HandCount`] ?? handPlayer?.[`${kind}Hand`]?.length ?? 0}
                    {#if state.game?.insideInformation?.actor === selectedShip && state.game.insideInformation.target === color}
                      {#each state.game.insideInformation[`${kind}Hand`] || [] as card, index}<button class="revealed-hand-card" class:selected={insideSelection?.kind === kind && insideSelection?.index === index} aria-label={`View ${kind} card ${index + 1}`} aria-pressed={insideSelection?.kind === kind && insideSelection?.index === index} onclick={() => insideSelection={kind,index,card}}><img src={cardImage(card)} alt="" draggable="false"></button>{/each}
                    {:else if state.openPlay && handPlayer?.[`${kind}Hand`]?.length}
                      <!-- Open play: every hand is face up. -->
                      {#each handPlayer[`${kind}Hand`] as card}<img src={cardImage(card)} alt={`${kind} card`} draggable="false">{/each}
                    {:else}{#each Array(count) as _}
                      <img src={kind === 'theme' ? '/cards/theme/back.webp' : `/cards/voyage/back-${['spring','summer','autumn','winter'].includes(state.game?.season?.toLowerCase()) ? state.game.season.toLowerCase() : 'winter'}.webp`} alt={`${kind} card, face down`} draggable="false">
                    {/each}{/if}
                  {/each}
                </div>
              {/if}
            <button disabled={insideTargetPending || !!state.game?.insideInformation || (!!trickeryCard || !!insideCard) && (color === selectedShip || status !== 'Connected' || (!!insideCard && !(state.game?.players?.[color]?.themeHandCount ?? state.game?.players?.[color]?.themeHand?.length)))} aria-label={insideCard ? `Inspect ${heroNames[color] || color} hand` : trickeryCard ? `Swap hands with ${heroNames[color] || color}` : `View ${heroNames[color] || color}'s ship; ${fame} fame`} aria-pressed={previewShip === color} onclick={() => { if (insideCard) { insideTargetPending=true; send({type:'play-inside-information',path:insideCard,target:color}); setTimeout(() => { insideTargetPending=false; }, 5000); } else if (trickeryCard) { send({type:'play-trickery',path:trickeryCard,target:color}); trickeryCard=null; handsView=false; } else { previewShip=color; if (handsView) handsView=false; } }}>
              <span class="preview-sheet">
                <img class="sheet" src={`/assets/ship-sheets/${color}.webp?v=19`} alt="" draggable="false">
            <ShipFameToken color={color} tokens={fameTokens(state.game, color)} />
                <span class="ship-fame" aria-label={`${fame} fame`}>{fame}</span>
                {#if state.game?.helens?.some(token => token.owner === color)}<img class="ship-helen" class:helen-unwilling={state.game?.helenWilling === false} src={shipHelenImage(color)} alt="" draggable="false">{/if}
                {#each displayedShipCargo(shipCargo,lightGiftByShip[color]) as gift (gift.id)}
                  {@const slot = shipSlots.find(item => item.id === gift.slot)}
                  {#if slot}<img class="preview-gift" class:helen-slot={slot.type === 'helen'} src={giftImage(gift)} alt="" draggable="false" style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`}>{/if}
                {/each}
              </span>
              <span class="ship-picker-label">{heroNames[color] || color}{color === selectedShip ? " (you)" : ""} <BotLabel lobby={state.lobby} {color} /></span>
            </button>
            </div>
          {/each}
          {/if}
          <button class="ship-view-toggle" class:progress-cue={!handsView} disabled={!!trickeryCard || !!insideCard} onclick={() => handsView = !handsView}>{handsView ? 'Show ship' : 'View hands'}</button>
        </nav>
        </div>

<style>
.ship-nav{position:absolute;top:0;left:0;z-index:2;display:flex;gap:8px}
.return-to-map,.ship-options,.ship-picker .ship-view-toggle{--interaction-color:#000;--interaction-ink:#fff}
.return-to-map,.ship-options{position:relative;padding:9px 15px;border:1px solid var(--interaction-color);border-radius:0;background:var(--interaction-color);color:var(--interaction-ink);font:inherit;line-height:normal;cursor:pointer}
:is(.return-to-map,.ship-options):focus-visible{outline:3px solid #e99d22;outline-offset:2px}
button{font:inherit;cursor:pointer}
button:focus-visible{outline:2px solid #e99d22;outline-offset:3px}
.helen-unwilling{rotate:180deg}
.ship-helen.helen-unwilling{rotate:none;transform:translate(-50%,-50%) rotate(180deg)}
.revealed-hand-card{flex:none;width:auto;padding:0;border:2px solid transparent;line-height:0;background:none;cursor:pointer}
.player-hands .revealed-hand-card.selected{border-color:#e99d22}
.player-hands .revealed-hand-card:focus-visible{outline:3px solid #e99d22}
.player-hands .revealed-hand-card img{margin:0}
.stack-target{outline:3px solid var(--summer,#e99d22);outline-offset:2px}
.ship-panel{position:relative;grid-area:board;min-width:0;min-height:0;container-type:size;display:flex;align-items:center;justify-content:center}
.ship-panel .ship-layout{display:block;flex:none;width:min(78cqw, 125cqh, calc(100cqw - min(18cqw, 24cqh) - 12px))}
.ship-picker{flex:none;width:min(18cqw, 24cqh);max-height:100%;overflow-y:auto;display:flex;flex-direction:column;gap:8px;margin-left:12px}
.ship-picker button{padding:0;background:transparent;border:0;cursor:pointer;line-height:0}
.ship-picker button:focus-visible{outline:3px solid #e99d22;outline-offset:2px}
.ship-picker-label{display:block;padding:4px 2px;color:var(--ink);font:600 12px/1.2 Arial,sans-serif;text-align:center}
.ship-panel .ship-sheet{width:100%}
.ship-picker .ship-view-toggle{align-self:flex-end;width:100%;padding:9px 15px;border:1px solid var(--interaction-color);border-radius:0;background:var(--interaction-color);color:var(--interaction-ink);font:inherit;line-height:normal;cursor:pointer}
.ship-picker.hands-picker .ship-view-toggle{width:min(18cqw, 24cqh)}
.player-hands{display:flex;align-items:center;gap:0;flex:1;min-width:0;overflow-x:auto}
.player-hands > :first-child{margin-left:auto}
.player-hands img{display:block;flex:none;height:calc(min(18cqw, 24cqh) * 960 / 1260);width:auto;aspect-ratio:5/7}
.showing-hands .ship-picker{width:min(100%, calc(min(78cqw, 125cqh) + min(18cqw, 24cqh) + 12px));margin-left:0}
.picker-row{display:flex;align-items:flex-start;gap:12px;min-width:0}
.picker-row > button{flex:none;width:100%}
.hands-picker .picker-row > button{width:min(18cqw, 24cqh)}
.preview-sheet{height:100%}
.ship-helen{position:absolute;left:46.03%;top:43.3%;width:11.5%;transform:translate(-50%,-50%);pointer-events:none}
.ship-gift.repair-target{outline:3px solid var(--phase-repair);outline-offset:2px;border-radius:6px;z-index:2;cursor:pointer;animation:repair-target-pulse 1.2s ease-in-out infinite alternate}
.ship-gift.untimely-selected{outline:3px solid #e99d22;outline-offset:2px;border-radius:6px;z-index:2}
.drag-source{opacity:0;pointer-events:none}
.ship-gift{touch-action:none;user-select:none;cursor:grab}
.ship-gift:active{cursor:grabbing}
.ship-gift:not(:disabled):hover img{transform:scale(1.06)}
.preview-sheet{position:relative;display:block;max-width:100%}
.ship-fame{position:absolute;top:2%;right:2%;z-index:1;display:grid;place-items:center;width:2.2em;height:2.2em;box-sizing:border-box;border-radius:50%;background:var(--fame-color);color:white;font:700 clamp(11px,1.3cqw,18px)/1 Arial,sans-serif}
.preview-gift{position:absolute;width:13.2%;transform:translate(-50%,-50%);pointer-events:none}
.preview-gift.helen-slot{width:11.5%}
.sheet{display:block;width:100%;height:auto}
.ship-layout{display:grid;grid-template-columns:minmax(0,2fr) minmax(220px,1fr);gap:clamp(16px,2vw,28px);align-items:stretch;container-type:inline-size}
.ship-sheet{position:relative;align-self:start}
.ship-slot,.ship-gift{position:absolute;transform:translate(-50%,-50%);width:13.2%;aspect-ratio:1;border:0;border-radius:50%;background:transparent;padding:0}
.ship-slot.helen-slot,.ship-gift.helen-slot{width:11.5%}
.ship-slot.target{outline:2px dashed #e99d22;outline-offset:2px}
.ship-slot:hover,.ship-slot:focus-visible{outline:3px solid #e99d22}
.ship-gift img{width:100%;display:block;transition:transform .15s var(--ease-out)}
@media (max-width:700px){.ship-layout{grid-template-columns:1fr}}
@keyframes repair-target-pulse{to{outline-color:#fff3e1}}
</style>
