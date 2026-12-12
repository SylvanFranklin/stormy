<script>
  import ShipFameToken from './ShipFameToken.svelte';
  import { fameTokens } from './trial-spoils.ts';
  let { side, trialColors, trialView, trialCardPreview, trialHover, shipView = $bindable(), previewShip, heroNames, selectedDeck = $bindable(), selectedPhase = $bindable(), trialColor, displayedShipCargo, state, lightGiftByShip, shipSlots, giftImage, shipSize, trialDragOver = $bindable(), dismissDetailsOnAction, send, heroColors, trialAction } = $props();
</script>

{#snippet trialBox()}
{@const color = trialColors[side]}
  {@const own = trialView.solo || side === trialView.viewer}
  {@const sidePreview = trialCardPreview?.side === side ? trialCardPreview : null}
  {@const sideHover = trialHover && (trialHover.side ?? trialView.viewer) === side ? trialHover : null}
  {@const played = trialView.played[side]}
  <aside class="sidebar trial-sidebar" class:trial-right={side === 1} class:trial-opponent={!own} aria-label={`${heroNames[color] || 'Combatant'}'s combat area`}>
    {#if shipView && previewShip === color}
    <button class="trial-mini-field" onclick={() => { selectedDeck=null; selectedPhase=null; shipView = false; }} aria-label="Return to trial combat">
      {#each [0, 1] as fieldSide}<span class="mini-combatant" style:--trial-player-color={trialColor(trialColors[fieldSide])}><strong>{heroNames[trialColors[fieldSide]]} · {trialView.hitPoints[fieldSide]}</strong><span class="mini-dice">{#each trialView.faces[fieldSide] || [] as path}<img src={path} alt="" draggable="false">{/each}</span></span>{/each}
    </button>
    {:else}
    <section class="ship-preview trial-mini-ship" aria-label={`${heroNames[color] || 'Combatant'}'s ship`}>
      <!-- The combatants' ships are shown for reference only and do not open the expanded ship view. -->
      <div class="sheet-button" aria-label={`${heroNames[color] || 'Combatant'}'s ship`}>
        <span class="preview-sheet">
          <img class="sheet" src="/assets/ship-sheets/{color}.webp?v=19" alt="" draggable="false">
            <ShipFameToken color={color} tokens={fameTokens(state.game, color)} />
          {#each displayedShipCargo(state.game?.players?.[color]?.cargo || [],lightGiftByShip[color]).filter(gift => shipSlots.some(slot => slot.id === gift.slot)) as gift (gift.id)}
            {@const slot = shipSlots.find(slot => slot.id === gift.slot)}
            <img class="preview-gift" class:helen-slot={slot.type === 'helen'} src={giftImage(gift)} alt="" draggable="false" style:left={`${slot.x / shipSize.width * 100}%`} style:top={`${slot.y / shipSize.height * 100}%`}>
          {/each}
        </span>
      </div>
    </section>
    {/if}
    <div class="gameplay-area" class:trial-drop={own && trialDragOver} role="region" aria-label={`${heroNames[color] || 'Combatant'}'s played card`} ondragover={(event) => { if (!own || !event.dataTransfer?.types.includes('application/x-trial-card')) return; event.preventDefault(); trialDragOver = true; }} ondragleave={() => trialDragOver = false} ondrop={(event) => { trialDragOver = false; if (!own) return; const card = event.dataTransfer?.getData('application/x-trial-card'); if (!card) return; event.preventDefault(); trialView.playCard?.(card); }}>
      {#if own && (sidePreview || sideHover)}
        {@const shown = sidePreview || sideHover}
        <section class="turn-panel card-preview-panel" aria-label="Combat card preview">
          <div class="interaction-scroll card-view"><img class="preview-card" src={shown.path} alt={`${shown.name} combat card`}></div>
          {#if sideHover && !sidePreview}<div class="staging-subtitle click-hint">{sideHover.playable === false ? '(cannot be played now)' : '(click to play)'}</div>{/if}
        </section>
      {:else if played}
        <section class="turn-panel card-preview-panel" aria-label="Played combat card">
          <div class="interaction-scroll card-view"><img class="preview-card" src={own && played !== 'hidden' ? played : '/cards/combat/back.webp'} alt={own ? 'Your played combat card' : `${heroNames[color] || 'Opponent'} has played a card`}></div>
        </section>
      {:else if trialView.lastPlayed?.[side]}
        <section class="turn-panel card-preview-panel" aria-label="Card played last round">
          <div class="interaction-scroll card-view"><img class="preview-card" src={trialView.lastPlayed[side]} alt={`${heroNames[color] || 'Combatant'} played this card last round`}></div>
        </section>
      {/if}
    </div>
    <div class="gameplay-actions" use:dismissDetailsOnAction role="group" aria-label="Combat actions">{#if own}{#if shipView}<button onclick={() => { selectedDeck=null; selectedPhase=null; shipView = false; }}>Return to trial combat</button>{:else if sidePreview}<button class="progress-cue" disabled={sidePreview.playable === false} title={sidePreview.playable === false ? 'This card cannot be played right now' : undefined} onclick={sidePreview.play}>Play card</button><button class="progress-cue trial-cancel" onclick={sidePreview.close}>Cancel</button>{:else if state.game?.trialMeeting?.stage === 'combat' && state.trialCombat?.outcome && trialView.victory}<button class="progress-cue" onclick={() => send({type:'trial-continue'})}>Continue voyage</button>{:else if trialView.solo}{#if state.trialCombat?.outcome && !trialView.seen?.[side]}<button class="progress-cue player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} onclick={() => trialView.seeOutcome?.(side)}>Continue</button>{:else if !state.trialCombat?.outcome && trialView.reviewed?.[side] === false}<button class="progress-cue player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} onclick={() => trialView.done?.(side)}>Done</button>{:else if !state.trialCombat?.outcome && !trialView.acted?.[side]}<button class="progress-cue player-action" style:--player-button-color={`var(--${heroColors[color]}-action, var(--${heroColors[color]}-dark))`} onclick={() => trialView.pass?.(side)}>Roll</button>{:else if !state.trialCombat?.outcome}<button disabled>Waiting for {heroNames[trialColors[1 - side]] || 'the other player'}</button>{/if}{:else if trialAction}<button class="progress-cue" onclick={trialAction.run}>{trialAction.label}</button>{:else if state.trialCombat && !state.trialCombat.outcome}<button disabled>Waiting for {heroNames[trialColors[1 - side]] || 'the other player'}</button>{/if}{/if}</div>
  </aside>
{/snippet}
{@render trialBox()}

<style>
button{font:inherit;cursor:pointer}
button:focus-visible{outline:2px solid #e99d22;outline-offset:3px}
.ship-preview{height:100%}
.sheet-button,.preview-sheet{height:100%}
:global(main.trial-ended) .trial-sidebar{display:none}
.trial-sidebar.trial-right{grid-column:3}
.trial-sidebar .gameplay-actions button.trial-cancel{background:#8a2418;border-color:#8a2418;color:#fff}
.gameplay-area.trial-drop{outline:4px dashed var(--interaction-color);outline-offset:-14px}
.trial-mini-field{flex:none;height:clamp(110px,22dvh,220px);display:flex;flex-direction:column;justify-content:center;gap:8px;padding:10px;border:7px solid #000;background:var(--paper);color:var(--ink);font:14px Georgia,serif;cursor:pointer}
.mini-combatant{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--trial-player-color)}
.mini-dice{display:flex;gap:4px}
.mini-dice img{width:clamp(24px,4dvh,40px);aspect-ratio:1}
.trial-sidebar .gameplay-actions{min-height:38px}
.trial-sidebar .click-hint{margin:6px 0 10px}
.trial-mini-ship{flex:none;height:clamp(110px,22dvh,220px)}
.trial-mini-ship .sheet-button{cursor:default}
.trial-mini-ship .sheet-button,.trial-mini-ship .preview-sheet{height:100%}
.trial-mini-ship .sheet{display:block;height:100%;width:auto;max-height:100%;max-width:100%}
.sidebar{grid-column:1;grid-row:1 / 3;height:100%;min-width:0;min-height:0;display:flex;flex-direction:column;gap:12px}
.gameplay-area{position:relative;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;background:var(--paper);border:7px solid #000}
.gameplay-area :global(p),.gameplay-area :global(h2){position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important;border:0!important}
.gameplay-area:focus-visible{outline:2px solid #e99d22;outline-offset:2px}
.gameplay-area .turn-panel{background:transparent;color:var(--ink);border:0;margin:0}
.ship-preview .sheet{max-height:25dvh;width:auto;max-width:100%;margin:auto}
.gameplay-area .turn-panel{min-height:100%;display:flex;flex-direction:column;gap:10px}
.gameplay-area .turn-panel::after{content:"";order:1;flex:1 0 0}

.turn-panel{background:#252525;color:#e7ddcb;border:1px solid #42403c;padding:18px;margin-bottom:18px}




.preview-card{display:block;width:100%;height:auto;margin:12px auto 0}
.sheet-button{position:relative;display:flex;justify-content:center;width:100%;padding:0;border:0;background:transparent;cursor:pointer}
.preview-sheet{position:relative;display:block;max-width:100%}
.preview-gift{position:absolute;width:13.2%;transform:translate(-50%,-50%);pointer-events:none}
.preview-gift.helen-slot{width:11.5%}
.sheet-button:focus-visible{outline:none}
.sheet{display:block;width:100%;height:auto}
@media (max-width:700px){.trial-sidebar.trial-opponent{display:none}}
@media (max-width:700px){.trial-mini-ship{display:none}}
@media (max-width:700px){.sidebar{position:fixed;z-index:10;left:10px;right:10px;top:auto;bottom:max(10px,env(safe-area-inset-bottom));height:min(42dvh, 330px);gap:8px}}
@media (max-width:700px){.ship-preview{width:min(38%, 180px)}}
@media (max-width:700px){.ship-preview .sheet{max-height:12dvh}}
.gameplay-area{container-type:size;--action-space:96px}


.gameplay-area .turn-panel{position:relative;height:100%;min-height:180px;overflow:hidden;padding-bottom:calc(18px + var(--action-space))}

.gameplay-area .interaction-scroll{order:0;flex:0 1 auto;min-height:0;overflow:auto}
.gameplay-area .interaction-scroll img{display:block;width:100%;height:auto;margin:0}
.staging-subtitle{margin:-4px 0 8px;text-align:center}
.gameplay-area .turn-panel::after{min-height:0;flex:1 1 0}



.gameplay-area .turn-panel::before{display:none}
.gameplay-area .turn-panel{min-height:0;height:100%;padding-bottom:18px;overflow:auto}
.gameplay-area .turn-panel::after{display:none}
.gameplay-actions{flex:0 0 134px;display:flex;flex-direction:column;gap:10px;min-width:0;background:transparent}
.gameplay-actions button{display:block;flex:none;width:100%;height:38px;padding:0 38px;border:1px solid var(--action-color,var(--interaction-color));border-radius:0;background:var(--action-color,var(--interaction-color));color:var(--action-ink,var(--interaction-ink));font:inherit;cursor:pointer}
.gameplay-actions button.player-action{background:var(--player-button-color);border-color:var(--player-button-color);color:#fff}
.gameplay-actions button:disabled{opacity:.45;filter:saturate(.6);cursor:not-allowed}
.gameplay-actions button[style*="--destination-color"]{background:var(--destination-color);border-color:var(--destination-color);color:var(--destination-ink,#fff3e1)}
.sidebar{gap:8px}
.ship-preview .sheet{max-height:26dvh}
.gameplay-actions{flex:0 1 auto;min-height:0;max-height:100%;overflow-y:auto;gap:6px}
.gameplay-area .turn-panel:has(.card-view){padding:6px}
.gameplay-area .card-view{flex:1 1 0;min-height:0;display:flex;justify-content:center;overflow:hidden}
.gameplay-area .card-view img{width:100%;height:100%;min-height:0;object-fit:contain;object-position:center top}
@media (max-width:700px){.sidebar{gap:6px}}
@media (max-width:700px){.ship-preview .sheet{max-height:12dvh}}
@media (min-width:701px){:global(main.trial-mode) .trial-sidebar{grid-row:1 / 3}}
:global(.compact-mode) .sidebar{gap:0}
:global(.compact-mode) .gameplay-area{border:0}
@media (max-width:700px){:global(.compact-mode) .sidebar{left:0;right:0;bottom:env(safe-area-inset-bottom)}}
@media (min-width:701px){:global(main.trial-mode:not(.map-expanded).has-turn-tracker) .trial-sidebar{grid-row:1 / 3}}
:global(main.hide-island-borders) :is(.gameplay-area,.trial-mini-field){border:0}
:global(.compact-mode) :is(.sidebar){background:transparent}
</style>
