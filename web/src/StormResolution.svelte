<script>
  import boardImage from './assets/board.webp';
  import DifferentialRoll from './DifferentialRoll.svelte';
  import { boardSize } from './board-sites.ts';
  import cards from '../cards.json';
  import { interceptSourceLabel } from './intercept.ts';
  import { seaRegions } from './board-geometry.ts';
  let { encounter, send, connected, adminMode = false, stormPosition = null, shipPosition = null, shipColor = 'blue', previewLabel = null, cargo = [], interceptAllyName = null, interceptAttackerName = null } = $props();
  let viewBox = $derived.by(() => {
    const storm = stormPosition || shipPosition || {x: .5, y: .5};
    const ship = shipPosition || storm;
    const sx = storm.x * boardSize.width, sy = storm.y * boardSize.height;
    const px = ship.x * boardSize.width, py = ship.y * boardSize.height;
    const width = Math.min(boardSize.width, Math.max(360, Math.abs(sx - px) + 160, (Math.abs(sy - py) + 160) * 1.5));
    const height = width / 1.5;
    const x = Math.max(0, Math.min(boardSize.width - width, (sx + px - width) / 2));
    const y = Math.max(0, Math.min(boardSize.height - height, (sy + py - height) / 2));
    return `${x} ${y} ${width} ${height}`;
  });
  import { heroNames } from './heroes.ts';
  const interceptCard = cards.theme.find(path => /-intercept\.webp$/.test(path));
  let interceptIntro = $derived(encounter.source === 'intercept' && encounter.stage === 'roll' && !encounter.roll);
  let stormSea = $derived(!encounter.source ? seaRegions.find(sea => sea.id === encounter.sea) : null);
</script>
<section class="storm-resolution" aria-labelledby="storm-resolution-title">
  <svg class="storm-map" {viewBox} role="img" aria-label="Board region showing the storm and player ship">
      <image href={boardImage} width={boardSize.width} height={boardSize.height} />
      {#if stormSea}<path class="storm-sea" d={stormSea.path} fill-rule="evenodd" />{#if stormSea.fillPath}<path class="storm-sea sea-fill" d={stormSea.fillPath} fill-rule="evenodd" />{/if}{/if}
      {#if stormPosition}<image href="/assets/tokens/storm.webp" x={stormPosition.x * boardSize.width - boardSize.width * .02} y={stormPosition.y * boardSize.height - boardSize.width * .02} width={boardSize.width * .04} height={boardSize.width * .04} />{/if}
      {#if shipPosition}<image href={`/assets/tokens/ship-${shipColor === 'orange' ? 'yellow' : shipColor}.webp`} x={shipPosition.x * boardSize.width - boardSize.width * .025} y={shipPosition.y * boardSize.height - boardSize.width * .025} width={boardSize.width * .05} height={boardSize.width * .05} />{/if}
  </svg>
  <header class="storm-header">
    <span class="kicker">VOYAGE · RESOLUTION</span>
    <h2 id="storm-resolution-title">{previewLabel || (encounter.source === 'intercept' ? interceptSourceLabel(encounter, interceptAttackerName) : encounter.source === 'leviathan' ? 'Leviathan' : `${heroNames[shipColor] || shipColor} hit by Storm`)}</h2>
  </header>
  {#if !previewLabel}
  {#if !encounter.source}<p>{encounter.water.shade === 'light' ? 'Shallow water' : 'Open water'}{encounter.modifier ? ` · ${encounter.modifier.label} +${encounter.modifier.value}` : ' · no modifier'}</p>{/if}
  {#if interceptIntro}
    <div class="intercept-card-view"><img class="intercept-card" src={interceptCard} alt="Intercept theme card"></div>
  {:else}
  <DifferentialRoll rollLabel="Roll 2d6 damage" modifiers={encounter.modifier ? [encounter.modifier] : []} result={encounter.roll} onroll={() => send({type:'roll-storm'})} adminMode={adminMode && encounter.stage === 'result' && Array.isArray(encounter.damageIds)} onadjust={(index) => send({type:'admin-adjust-storm-die',index})} disabled={!connected || !['roll','result'].includes(encounter.stage)} />
  {/if}
  {#if encounter.roll}
    {#if encounter.stage === 'result'}<button onclick={() => send({type:'advance-storm'})} disabled={!connected}>Draw damage</button>
    {:else if encounter.stage === 'cargo'}<p>Load all damage onto your ship. Move gifts to staging to make room.</p>
    {:else if encounter.stage === 'shipwreck'}<p>{encounter.source === 'intercept' ? interceptAllyName ? `Your gifts go to ${interceptAllyName}.` : 'Your gifts return to the Gift Pool.' : encounter.noAvailablePalace ? 'There is no available palace. Your ship is shipwrecked.' : 'Heavy damage in all three middle slots has shipwrecked your ship.'}</p><button onclick={() => send({type:'finish-shipwreck'})} disabled={!connected || encounter.source === 'intercept' && cargo.some(gift => gift.kind === 'damage' && !gift.slot)}>{encounter.source === 'intercept' ? `Go to ${encounter.modifier?.label}` : 'Go to shipwreck'}</button>
    {:else if encounter.stage === 'sweep-choice'}<p>Choose an available palace in the storm's destination sea on the board.</p>
    {:else if encounter.stage === 'waiting'}<p>Waiting for the other players to finish loading.</p>
    {:else if ['sweeping','sweep-drop'].includes(encounter.stage)}<p>The storm is sweeping your ship.</p>
    {:else if encounter.stage === 'ready'}<button data-default-action onclick={() => send({type:'finish-storm'})} disabled={!connected}>{encounter.source === 'intercept' ? 'Continue' : `Sweep ${encounter.tokens.filter(t=>t==='swept').length} seas`}</button>{/if}
  {/if}
  {/if}
</section>
<style>
.storm-resolution{background:#252525;color:#e7ddcb;border:1px solid #42403c;padding:18px;margin-bottom:18px}.kicker{font:11px Arial,sans-serif;letter-spacing:.1em;color:#e99d22}.storm-resolution h2{font-size:22px;font-weight:normal;margin:5px 0 8px}.storm-header{text-align:center;container-type:inline-size}.storm-map{display:block;width:calc(100% + 36px);height:auto;aspect-ratio:3/2;margin:-18px -18px 0;border-bottom:7px solid #000}.storm-sea{fill:var(--season-color,#001f3f);fill-opacity:.3;stroke:color-mix(in srgb,var(--season-color,#001f3f),white 65%);stroke-opacity:.85;stroke-width:2}.storm-sea.sea-fill{stroke:none}.storm-resolution:has(.intercept-card-view) .storm-map{flex:0 1 auto;min-height:0;max-height:35%}.intercept-card-view{flex:1 1 0;min-height:0;display:flex;justify-content:center}.intercept-card{display:block;width:min(100%,180px);height:100%;min-height:0;object-fit:contain;object-position:center top}.storm-resolution p{font-size:14px;line-height:1.45;margin:10px 0}.storm-resolution button{width:100%;padding:10px;border:1px solid var(--interaction-color, var(--season-color, #001f3f));background:var(--interaction-color, var(--season-color, #001f3f));color:var(--interaction-ink, var(--season-ink, #fff3e1));font:inherit;cursor:pointer}.storm-resolution button:disabled{opacity:.5}
</style>
