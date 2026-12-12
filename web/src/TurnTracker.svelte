<script>
  import { playerArriving } from './game-state.ts';
  import { voyageIndicator } from './voyage-indicator.ts';
  import { trackerPhases } from './phase-order.ts';
  import { palaceById } from './palaces.ts';
  import { oracleSites } from './board-sites.ts';
  let { state, showIndicator = true, compact, selectedShip, activeName, activeColor, allActivePhaseColor, voyageStatus, onphase = null, onphasehover = null, oncycle, viewingName, encounterApproach = null } = $props();
  // The bar shows only the stage of the round in play: upkeep (with what follows), the voyage, or the encounter.
  const stagePhases = {upkeep:['helen-year','voyage','hospitality'], voyage:['voyage','hospitality'], encounter:['hospitality','oracle','end','helen']};
  let stage = $derived.by(() => {
    const game = state.game;
    if (!game) return null;
    // Entering a game (welcome and Paris setup) shows the round outline: upkeep, voyage, and encounter.
    if (['welcome','helen-year','upkeep','paris'].includes(game.phase)) return 'upkeep';
    if (['paris','pre-voyage','voyage'].includes(game.phase) || game.roundPhase === 'voyage' || game.phase === 'hospitality' && game.encounterStep === 'arrival' || playerArriving(game, selectedShip)) return 'voyage';
    if (game.roundPhase === 'encounter' || ['hospitality','end'].includes(game.phase)) return 'encounter';
    return null;
  });
  // The encounter stage drops the oracle step unless the encountering ship is at a palace with an intact oracle.
  let oracleHere = $derived.by(() => {
    const game = state.game;
    const palace = palaceById(game?.palaceId ?? game?.players?.[game?.activePlayer]?.encounterPalace);
    return !!palace && !game?.sackedPalaces?.[palace.id]?.length && oracleSites.some(site => site.x === palace.x && site.y === palace.y);
  });
  // Hovering diplomacy or sack palace previews that approach in the encounter segment.
  let approach = $derived(encounterApproach === 'diplomacy' ? 'diplomacy' : encounterApproach === 'sack-palace' ? 'sack' : null);
  const phaseLabel = phase => phase === 'upkeep' ? 'trade' : phase === 'helen-year' ? 'upkeep' : phase === 'voyage-end' ? 'post-voyage' : phase === 'end' ? 'repair' : phase === 'hospitality' ? (approach === 'sack' ? 'sack palace' : approach || 'encounter') : phase;
  // Paris setup comes before the first round, so its label takes the whole bar.
  let shownPhases = $derived(voyageIndicator(state.game) === 'paris-setup' ? ['voyage'] : trackerPhases(state).filter(phase => (!stage || stagePhases[stage].includes(phase)) && !(stage === 'encounter' && phase === 'oracle' && !oracleHere)));
  // The voyage stage spells out pre-voyage, each week, and post-voyage; storm resolution keeps its full-width label.
  // Post-voyage has no segment; the arrival draw keeps its color on the frame.
  let arrivalStep = $derived(!voyageIndicator(state.game) && playerArriving(state.game, selectedShip));
  let voyaging = $derived(stage === 'voyage' && voyageIndicator(state.game) !== 'storm-resolution');
</script>
    <nav class="turn-tracker" class:compact class:arrival-step={arrivalStep} aria-label="Turn progress">
      <div class="phase-progress">
        <ol class:voyaging={stage === 'voyage'} class:upkeeping={stage === 'upkeep'} class:encountering={stage === 'encounter'} style:--encounter-share={shownPhases.length - 1}>{#each shownPhases as phase}
          {@const indicator = voyageIndicator(state.game)}
          {@const selected = phase === 'voyage' && indicator === 'storm-resolution' ? indicator : phase}
          {@const arriving = !indicator && playerArriving(state.game, selectedShip)}
          {@const current = phase === 'voyage-end' ? arriving : ['hospitality','oracle','helen'].includes(phase) ? state.game.phase === 'hospitality' && state.game.encounterStep === (phase === 'hospitality' ? 'hosting' : phase) : (state.game.phase === phase || (phase === 'helen-year' && state.game.phase === 'upkeep') || (phase === 'voyage' && indicator) || (phase === 'voyage' && state.game.phase === 'end' && state.game.roundPhase === 'voyage')) && !arriving && !(phase === 'hospitality' && ['arrival','helen'].includes(state.game.encounterStep)) && !(phase === 'end' && state.game.roundPhase === 'voyage')}
          <li class:current class:helen-phase={phase === 'helen'} class:oracle-phase={phase === 'oracle'} class:upkeep-phase={phase === 'upkeep'} class:helen-year-phase={phase === 'helen-year'} class:voyage-phase={phase === 'voyage'} class:encounter-phase={phase === 'hospitality'} class:diplomacy-approach={phase === 'hospitality' && approach === 'diplomacy'} class:sack-approach={phase === 'hospitality' && approach === 'sack'} class:end-phase={phase === 'end'} class:voyage-end-phase={phase === 'voyage-end'} aria-current={current ? 'step' : undefined}>
            <button class="phase-button" class:inert-phase={!onphase} data-phase={selected} tabindex={onphase ? undefined : -1} onclick={() => onphase?.(selected)} onpointermove={(event) => onphasehover?.([...event.currentTarget.querySelectorAll('.pre-step,.week-step,.week-gap')].map(step => { const box = step.getBoundingClientRect(); return event.clientX >= box.left && event.clientX < box.right ? step.dataset.source || step.textContent.trim().toLowerCase() : null; }).find(Boolean) || phase)} onpointerleave={() => onphasehover?.(null)} aria-label={`View ${selected === 'storm-resolution' ? 'storm resolution' : phaseLabel(phase)} phase`}>
            {#if phase === 'voyage' && voyaging}{@const week = state.game.voyagePlay || 1}<div class="voyage-steps expanded" aria-label="Voyage steps">{#if indicator === 'paris-setup'}<span class="pre-step paris-setup active-step" aria-current="step">Paris setup</span>{/if}{#each [1,2,3,4] as play}{@const cards = play === 1 ? indicator === 'pre-voyage' : indicator === 'inter-voyage' && week === play}{#if play > 1 || indicator !== 'paris-setup'}<span class="week-gap" class:active-step={cards} data-source={play === 1 ? 'pre-voyage' : 'inter-voyage'} aria-label={cards ? 'Voyage cards' : undefined} aria-hidden={cards ? undefined : 'true'} aria-current={cards ? 'step' : undefined}></span>{/if}<span class={`week-step week-${play}`} class:active-step={['voyage','end'].includes(state.game.phase) && !arriving && !indicator && week === play} aria-current={['voyage','end'].includes(state.game.phase) && !arriving && !indicator && week === play ? 'step' : undefined}>Week {play}</span>{/each}<span class="week-gap" class:active-step={arrivalStep} data-source="voyage-end" aria-label={arrivalStep ? 'Post-voyage' : undefined} aria-hidden={arrivalStep ? undefined : 'true'} aria-current={arrivalStep ? 'step' : undefined}></span></div>
            {:else if phase === 'voyage' && (state.game.phase === 'voyage' || indicator)}<div class="voyage-steps" aria-label={indicator ? undefined : 'Voyage weeks'}><div class="voyage-weeks" aria-hidden={indicator ? 'true' : undefined}>{#each [1,2,3,4] as play}<span class={`week-step week-${play}`} class:active-step={!indicator && state.game.voyagePlay === play} aria-label={`Week ${play}`} aria-current={!indicator && state.game.voyagePlay === play ? 'step' : undefined}>Week {play}</span>{/each}</div>{#if indicator}<span class="voyage-window active-step" class:paris-setup={indicator === 'paris-setup'} class:pre-voyage={indicator === 'pre-voyage'} class:inter-voyage={indicator === 'inter-voyage'} class:storm-resolution={indicator === 'storm-resolution'}>{indicator === 'paris-setup' ? 'Paris setup' : indicator === 'storm-resolution' ? 'Storm resolution' : 'Voyage cards'}</span>{/if}</div>

            {:else}<span class="phase-name">{phaseLabel(phase)}</span>{/if}
            </button>
          </li>
        {/each}</ol>
      </div>
      {#if showIndicator}<div class="turn-heading" style:background-color={allActivePhaseColor || (activeName && activeColor ? `var(--${activeColor}-action, var(--${activeColor}-dark))` : undefined)} style:color={allActivePhaseColor && state.game.phase === 'voyage' && (state.game.voyagePlay || 1) < 3 ? 'var(--season-ink)' : allActivePhaseColor || activeName && activeColor ? '#fff' : undefined}>
        {#if state.game.phase === 'helen-year'}<div class="turn-count">Turn {state.game.turn} out of 12</div>{:else if oncycle}<button type="button" class="active-player cycle-player" class:voyage-status-label={!!voyageStatus} onclick={oncycle} aria-label={`Cycle player view${viewingName ? `; viewing ${viewingName}` : ''}`} title={viewingName ? `Viewing ${viewingName} — click for next player` : 'Click for next player view'}>{voyageStatus || (allActivePhaseColor ? 'All' : activeName || '')}{#if viewingName}<span class="viewing-player">Viewing {viewingName}</span>{/if}</button>{:else}<div class="active-player" class:voyage-status-label={!!voyageStatus}>{voyageStatus || (allActivePhaseColor ? 'All' : activeName || '')}</div>{/if}
      </div>{/if}
    </nav>
<style>
.turn-tracker{--status-frame-color:#000;flex:1;display:flex;min-height:42px;align-items:center;gap:8px;min-width:0;padding:0;color:var(--ink)}
.turn-tracker:has(.helen-year-phase.current),.turn-tracker:has(.helen-phase.current){--status-frame-color:var(--phase-helen)}
.turn-tracker:has(.voyage-phase.current){--status-frame-color:var(--phase-voyage)}
.turn-tracker.arrival-step{--status-frame-color:var(--phase-arrival)}
.turn-tracker:has(.encounter-phase.current){--status-frame-color:var(--phase-encounter)}
.turn-tracker:has(.encounter-phase.current.diplomacy-approach){--status-frame-color:var(--phase-diplomacy)}
.turn-tracker:has(.encounter-phase.current.sack-approach){--status-frame-color:var(--phase-sack)}
.turn-tracker:has(.oracle-phase.current){--status-frame-color:var(--phase-oracle)}
.turn-tracker:has(.end-phase.current){--status-frame-color:var(--gift-heavy)}
.turn-tracker:has(.upkeep-phase.current){--status-frame-color:var(--phase-trade)}
.turn-tracker:has(.week-1.active-step){--status-frame-color:var(--phase-voyage-1)}
.turn-tracker:has(.week-2.active-step){--status-frame-color:var(--phase-voyage-2)}
.turn-tracker:has(.week-3.active-step){--status-frame-color:var(--phase-voyage-3)}
.turn-tracker:has(.week-4.active-step){--status-frame-color:var(--phase-voyage-4)}
.turn-tracker:has(.voyage-window.paris-setup){--status-frame-color:var(--phase-paris-setup)}
.turn-tracker:has(.voyage-window.pre-voyage),.turn-tracker:has(.pre-step.active-step),.turn-tracker:has(.week-gap.active-step){--status-frame-color:var(--phase-pre-voyage)}
.turn-tracker:has(.voyage-window.inter-voyage){--status-frame-color:var(--phase-voyage)}
.turn-tracker:has(.voyage-window.storm-resolution){--status-frame-color:var(--phase-storm-dark)}
.turn-heading{box-sizing:border-box;flex:none;width:360px;max-width:100%;display:flex;align-items:stretch;align-self:stretch;gap:0;min-width:0;white-space:nowrap;background:var(--paper);border:7px solid #000}
.cycle-player{border:0;background:transparent;font:inherit;cursor:pointer;flex-direction:column}.cycle-player:focus-visible{outline:3px solid currentColor;outline-offset:-3px}.viewing-player{font-size:.7em;text-transform:none}
.turn-count,.active-player{display:flex;flex:1;align-items:center;justify-content:center;padding:3px 6px;color:inherit;text-align:center;text-transform:capitalize;white-space:nowrap}
.voyage-status-label{white-space:normal;font-size:14px;line-height:1.1}
.phase-progress{display:flex;align-self:stretch;flex:1;min-width:0;margin-left:0;overflow-x:auto;background:var(--paper);border:7px solid var(--status-frame-color)}.phase-progress ol{flex:1}.turn-tracker ol{display:flex;height:100%;min-width:300px;list-style:none;gap:0;padding:0;margin:0}.turn-tracker li{display:flex;flex:1 0 auto;min-width:0;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:3px 6px;color:#fff7e9;text-transform:capitalize;font:inherit}.turn-tracker li.current .phase-name{text-decoration:underline;text-underline-offset:3px}.turn-tracker li.upkeep-phase{background:var(--phase-trade);color:#6F210A}.turn-tracker li.oracle-phase{background:var(--phase-oracle);color:#fff}.turn-tracker li.helen-phase{background:var(--phase-helen);color:#fff7e9}.turn-tracker li.helen-year-phase{background:var(--phase-helen);color:#fff7e9}.turn-tracker li.voyage-phase{background:var(--phase-voyage);color:var(--season-ink)}.turn-tracker li.encounter-phase{background:var(--phase-encounter)}.turn-tracker li.encounter-phase.diplomacy-approach{background:var(--phase-diplomacy)}.turn-tracker li.encounter-phase.sack-approach{background:var(--phase-sack)}.turn-tracker li.voyage-end-phase{background:var(--phase-arrival);color:#fff3e1}.turn-tracker li.end-phase{background:var(--phase-repair);color:#fff}.turn-tracker li.voyage-phase:not(:has(.voyage-steps)){color:#fff;background:linear-gradient(90deg,var(--phase-voyage-1) 0 25%,var(--phase-voyage-2) 25% 50%,var(--phase-voyage-3) 50% 75%,var(--phase-voyage-4) 75%)}.turn-tracker li.voyage-phase:has(.voyage-steps){padding:0;background:transparent}.voyage-steps{position:relative;display:flex;width:100%;height:100%;min-height:22px;gap:0;font:inherit}.voyage-weeks{display:flex;width:100%;height:100%}.voyage-weeks[aria-hidden="true"]{visibility:hidden}.voyage-steps .voyage-window{position:absolute;inset:0;z-index:1;color:#102f2e}.voyage-steps .voyage-window.paris-setup{background:var(--phase-paris-setup)}.voyage-steps .voyage-window.pre-voyage{background:var(--phase-pre-voyage);color:#fff}.voyage-steps .voyage-window.storm-resolution{isolation:isolate;background-color:var(--phase-storm-dark);color:#fff7e9}.voyage-window.storm-resolution::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(110deg,var(--phase-storm-light),var(--phase-storm-dark))}.voyage-steps .voyage-window.inter-voyage{background:var(--phase-voyage);color:#fff}.voyage-steps span{display:flex;flex:1 0 auto;align-items:center;justify-content:center;padding-inline:6px;background:var(--phase-voyage-1)}.voyage-steps span.active-step{font-weight:bold;text-decoration:underline;text-underline-offset:3px}.voyage-steps .week-2{background:var(--phase-voyage-2)}.voyage-steps .week-3{color:#fff7e9;background:var(--phase-voyage-3)}.voyage-steps .week-4{color:#fff7e9;background:var(--phase-voyage-4)}.voyage-steps .pre-step{background:var(--phase-pre-voyage);color:#fff}.voyage-steps .pre-step.paris-setup{background:var(--phase-paris-setup)}.phase-name{font-weight:bold}.encounter-steps{display:flex;width:100%;height:100%;min-height:22px;gap:0;font:inherit}.encounter-steps span{flex:1 0 auto;min-width:0;display:flex;align-items:center;justify-content:center;padding:2px 6px;text-align:center;color:#fff;text-overflow:ellipsis;overflow:hidden}.encounter-steps .hosting-step{background:var(--phase-hosting)}.encounter-steps .helen-step{background:var(--phase-helen)}.encounter-steps .oracle-step{background:var(--phase-oracle)}
.voyage-weeks:not([aria-hidden="true"]) span:not(.active-step),.voyage-steps.expanded span:not(.active-step):not(.pre-step):not(.week-gap){filter:brightness(.85)}
/* During upkeep, voyage and encounter split most of the bar evenly and upkeep takes half a share. */
.upkeeping li{flex:2 1 0}.upkeeping li.helen-year-phase{flex:1 1 0}
/* During the encounter stage, encounter takes half the bar and the other phases split the rest. */
.encountering li{flex:1 1 0}.encountering li.encounter-phase{flex:var(--encounter-share) 1 0}
.voyaging li.voyage-phase{flex:5 1 0}.voyaging li.encounter-phase{flex:2 1 0}.voyage-steps.expanded span{flex:1 1 0;min-width:0;padding-inline:2px;white-space:nowrap}
/* Unlabeled bars before each week, in the post-voyage color: the windows for Voyage cards. The open window has no highlight. */
.voyage-steps.expanded span.week-gap{flex:0 0 8px;padding:0;background:var(--phase-pre-voyage)}.phase-name{font-weight:normal}.turn-tracker li{padding:0}.phase-button{display:flex;align-items:center;justify-content:center;width:100%;height:100%;min-height:22px;padding:3px 6px;border:0;background:transparent;color:inherit;font:inherit;text-transform:inherit;cursor:pointer}.phase-button.inert-phase{cursor:default;transform:none;transition:none}.voyage-phase:has(.voyage-steps) .phase-button{padding:0}.phase-button:focus-visible{outline:2px solid currentColor;outline-offset:-3px}
.compact,.compact .turn-heading{gap:0}.compact .turn-heading,.compact .phase-progress{border:0}
@media(max-width:700px){.turn-heading{gap:0}.turn-tracker{gap:8px}.compact,.compact .turn-heading{gap:0}}
</style>
