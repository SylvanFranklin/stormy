<script>
  import { heroes } from './heroes.ts';
  import { availableHeroes } from './hero-selection.ts';
  // Every hero, in the map area. `hover` is the free hero under the pointer, for the pick order preview. The picking seat clicks one to choose it.
  let { selection, seats = [], picking = false, connected = true, onpick = () => {}, hover = $bindable(''), pointedHero = $bindable('') } = $props();
  let open = $derived(availableHeroes(selection));
  const signed = (value) => (value > 0 ? '+' : '') + value;
  // The preview stays for a moment after the pointer leaves a hero, so it does not flicker in the gaps between boxes.
  const hoverLinger = 180;
  let hoverTimer, pointerTimer;
  function enter(color) { clearTimeout(hoverTimer); hover = color; }
  function leave(color) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => { if (hover === color) hover = ''; }, hoverLinger); }
  function point(event, color) {
    if (event.pointerType === 'touch') return;
    clearTimeout(pointerTimer);
    pointedHero = color;
  }
  function unpoint(event) {
    if (event.pointerType === 'touch') return;
    pointerTimer = setTimeout(() => { pointedHero = ''; }, hoverLinger);
  }
  $effect(() => () => {
    clearTimeout(hoverTimer);
    clearTimeout(pointerTimer);
  });
  // A hero that was just taken, or is no longer allowed, stops the preview at once.
  $effect(() => { if (hover && !open.includes(hover)) hover = ''; });
  // Why a free hero cannot be chosen now; shown as a badge at the bottom of its box.
  const noteFor = (hero) => selection.picks.includes(hero.color) ? '' : !hero.playable ? 'Not yet playable' : open.includes(hero.color) ? '' : selection.picks.length === 2 ? 'Not in a 2-player game' : 'Paris must be in play';
  let noteSpace = $derived(heroes.some(noteFor) ? 26 : 0);
  // Each hero shows the emblem of their fame token (typst/outputs/tokens.typ), without the label.
  // Every emblem gets the same height: what the box with the most text leaves in a half-height row.
  // 8px gap between rows; per box 16px padding, 4px border and 7px between the emblem and the text.
  let gridHeight = $state(0), textHeights = $state([]);
  let shipHeight = $derived(Math.max(48, Math.floor((gridHeight - 8) / 2 - 27 - noteSpace - Math.max(0, ...textHeights.filter(Boolean)))));
  // The bonus lines of the ship sheet (typst/outputs/ship.typ), in the same order.
  const bonuses = [['Diplomacy','diplomacy'],['Sack Palace','sack'],['Diplomacy gifts','diplomacyGifts'],['Hospitality gifts','hospitalityGifts'],['Sack gifts','sackGifts']];
</script>
<div class="hero-area" role="group" aria-label="Heroes">
  <div class="hero-grid" bind:clientHeight={gridHeight} style:--ship-height={`${shipHeight}px`}>
    {#each heroes as hero, index (hero.key)}
      {@const owner = selection.picks.indexOf(hero.color)}
      {@const canPick = picking && open.includes(hero.color)}
      {@const note = noteFor(hero)}
      <!-- aria-disabled, not disabled, so that every player's pointer still reaches the card. -->
      <button type="button" class="hero-card" class:pickable={canPick && connected} class:muted={!!note} class:taken={owner >= 0 || !open.includes(hero.color)} title={owner >= 0 ? `Chosen by ${seats[owner]?.name}` : undefined} style:--hero-light={`var(--${hero.key}-light)`}
        aria-disabled={!canPick || !connected} aria-label={canPick ? `Choose ${hero.name}` : undefined} onclick={() => { if (canPick && connected) onpick(hero.color); }}
        onpointerenter={(event) => { point(event, hero.color); if (open.includes(hero.color)) enter(hero.color); }} onpointerleave={(event) => { unpoint(event); leave(hero.color); }}
        onfocus={() => { if (open.includes(hero.color)) enter(hero.color); }} onblur={() => leave(hero.color)}>
        <img src={`/assets/tokens/emblem-${hero.color}.webp`} alt="" draggable="false">
        <span class="text" bind:clientHeight={textHeights[index]}>
          <strong>{hero.name}</strong>
          <em>{hero.title}</em>
          {#each bonuses.filter(([, field]) => hero[field]) as [label, field]}<span class="stats">{signed(hero[field])} {label}</span>{/each}
          {#if hero.ability}<span class="ability">{hero.ability}</span>{/if}
        </span>
        {#if note}<span class="note">{note}</span>{/if}
      </button>
    {/each}
    <!-- The eighth box: the server picks one of the free heroes. Its emblem is gray with a question mark. -->
    <button type="button" class="hero-card random-card" class:pickable={picking && connected} aria-disabled={!picking || !connected} onclick={() => { if (picking && connected) onpick('random'); }}
      onpointerenter={(event) => point(event, 'random')} onpointerleave={unpoint}>
      <img src="/assets/tokens/emblem-random.webp" alt="" draggable="false">
      <span class="text"><strong>Random hero</strong><em>Leave it to the gods</em></span>
    </button>
  </div>
</div>
<style>
  /* Eight boxes in four columns and two rows that fill the map area, so that no scroll is necessary. */
  .hero-area{grid-area:board;min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;box-sizing:border-box;display:flex;padding:8px;border:7px solid var(--rule);background:var(--paper);container-type:size}
  .hero-grid{flex:1;min-height:440px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:8px}
  .hero-card .text{display:flex;flex-direction:column;gap:3px}
  .hero-card{display:flex;flex-direction:column;gap:3px;min-width:0;min-height:0;overflow:hidden;padding:8px;border:2px solid #000;border-radius:0;background:var(--hero-light);color:#171717;font:16px/1.25 Georgia,serif;text-align:left;cursor:default}
  .hero-card > *{flex:none}
  .hero-card.pickable{cursor:pointer}
  .hero-card.pickable:hover{background:color-mix(in srgb,var(--hero-light),black 10%)}
  .hero-card:focus-visible{outline:2px solid #e99d22;outline-offset:3px}
  .hero-card.muted{background:color-mix(in srgb,var(--hero-light),#FCF8E7 65%);border-color:#0006}
  .hero-card.muted img{opacity:.6}
  .hero-card.random-card{background:#fff;color:#000}
  .hero-card.random-card.pickable:hover{background:#e6e6e6}
  .hero-card.random-card em{color:#000}
  /* A hero that a player holds, or that the rules do not allow now, is fully gray. */
  .hero-card.taken{filter:grayscale(1);opacity:.5;border-color:#0006}
  /* Every emblem has the same box at the top of its card, so the names below line up. */
  .hero-card img{flex:none;width:100%;height:var(--ship-height,120px);margin-bottom:4px;object-fit:contain;object-position:center}
  .hero-card strong{font-size:18px}
  .hero-card em,.hero-card .ability{font-size:14px}
  .hero-card em{color:#38342d}
  .hero-card .stats{font-size:14px;font-weight:bold}
  .hero-card .note{align-self:flex-start;margin-top:auto;padding:2px 6px;border:2px solid #000;background:#FCF8E7;color:#171717;font-size:11px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase}
  :global(main.hide-island-borders) .hero-area,:global(.compact-mode) .hero-area{border:0}
  /* A short map area uses smaller text so that each box keeps all its lines. */
  @container (max-height:620px){.hero-grid{min-height:400px}.hero-card,.hero-card .text{gap:1px}.hero-card{line-height:1.2}.hero-card strong{font-size:16px}.hero-card em,.hero-card .ability,.hero-card .stats{font-size:12.5px}}
  @media(max-width:700px){.hero-grid{min-height:0;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:none}.hero-card img{height:auto;aspect-ratio:2 / 1}}
</style>
