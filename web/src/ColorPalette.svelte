<script>
  // Every color the app uses: shared variables first, then recurring hard-coded values.
  const seasons = ['spring','summer','autumn','winter'];
  const variables = names => names.map(id => ({id, css:`var(--${id})`}));
  // Mirrors --phase-voyage-1…4 in phase-colors.css, resolved for each season.
  const voyageShade = (season, stage) => stage === 1 ? `var(--season-${season})` : `color-mix(in srgb, var(--season-${season}), black ${(stage - 1) * 20}%)`;
  const sections = [
    {title:'Seasons and voyage stages', note:'Voyage 1 is the season color; voyage, pre-voyage, end, storm and shipwreck use it during that season.', columns:['Voyage 1','Voyage 2','Voyage 3','Voyage 4'],
      rows:seasons.map(season => ({label:season, colors:[{id:`season-${season}`, label:`${season} 1`, css:voyageShade(season, 1)}, ...[2,3,4].map(stage => ({id:`phase-voyage-${stage}`, label:`${season} ${stage}`, css:voyageShade(season, stage)}))]}))},
    {title:'Heroes', columns:['Light','Dark','Action'],
      rows:['odysseus','menelaos','talthybius','paris','agapenor','teukros','dmetor'].map(hero => ({label:hero, colors:variables([`${hero}-light`,`${hero}-dark`, ...(hero === 'paris' ? ['paris-action'] : [])])}))},
    {title:'Gift weights', colors:variables(['gift-heavy','gift-medium','gift-light'])},
    {title:'Game phases', colors:variables(['phase-trade','phase-paris-setup','phase-inter-voyage','phase-arrival','phase-encounter','phase-hosting','phase-helen','phase-oracle','phase-diplomacy','phase-sack','phase-storm-light','phase-storm-dark','phase-repair'])},
    {title:'Interface', colors:variables(['paper','paper-deep','ink','ink-muted','charcoal','rule','accent','fame-color'])},
    {title:'Hard-coded colors', note:'Recurring values in components that have no shared variable yet.', colors:[
      ['#c8deef','sky background'],['#faf0df','board parchment'],['#fff3e1','panel text'],['#fff7e9','phase badge text'],['#3a2418','card-view text'],
      ['#b47b16','focus gold'],['#27231f','die ink'],['#e7ddcb','dark-page text'],['#42403c','dark-page border']
    ].map(([hex, label]) => ({id:hex, label, css:hex}))}
  ];
  let copiedId = $state(null);
  let copyStatus = $state('');
  let copyTimer;
  async function copy(id, key = id) {
    try {
      await navigator.clipboard.writeText(id);
      clearTimeout(copyTimer);
      copiedId = key;
      copyStatus = `Copied ${id}`;
      copyTimer = setTimeout(() => { copiedId = null; }, 2000);
    } catch {
      copiedId = null;
      copyStatus = 'Could not copy. Try opening this page on localhost or HTTPS and allow clipboard access.';
    }
  }
  $effect(() => () => clearTimeout(copyTimer));
</script>
<svelte:head><title>Color palette · Stormy Seas</title></svelte:head>
<main>
  <div class="copy-status" class:copy-error={copyStatus.startsWith('Could not copy')} role="status">{copyStatus}</div>
  {#each sections as section (section.title)}
    <section>
      <h2>{section.title}</h2>
      {#if section.note}<p>{section.note}</p>{/if}
      {#if section.rows}
        <div class="color-rows" role="table" aria-label={section.title} style:--columns={section.columns.length}>
          <div class="row" role="row"><span role="columnheader"></span>{#each section.columns as column}<span class="column-label" role="columnheader">{column}</span>{/each}</div>
          {#each section.rows as row (row.label)}
            <div class="row" role="row">
              <span class="row-label" role="rowheader">{row.label}</span>
              {#each row.colors as color (color.label || color.id)}
                {@const key = color.label || color.id}
                <button class="swatch" role="cell" class:copied={copiedId === key} style:background={color.css} onclick={() => copy(color.id, key)} title={`Copy ${color.id}`} aria-label={`Copy ${color.id}`}><span>{color.id}</span></button>
              {/each}
            </div>
          {/each}
        </div>
      {:else}
        <div class="color-grid" role="list" aria-label={section.title}>
          {#each section.colors as color (color.label || color.id)}
            {@const key = color.label || color.id}
            <article role="listitem">
              <button class="color-title" class:copied={copiedId === key} onclick={() => copy(color.id, key)} title={`Copy ${color.id}`} aria-label={`Copy ${color.id}`}><span>{color.label ? `${color.label} · ${color.id}` : color.id}</span></button>
              <div class="color-preview" style:background={color.css}></div>
            </article>
          {/each}
        </div>
      {/if}
    </section>
  {/each}
</main>
<style>
:global(body){margin:0;background:#c8deef url('/assets/sea-texture.webp') center / 459px auto repeat;color:#000;font-family:Georgia,serif}
main{padding:20px clamp(16px,3vw,48px) 60px}
section+section{margin-top:32px}h2{margin:0 0 4px;font-size:20px}section p{margin:0 0 12px;font:14px/1.4 Arial,sans-serif}h2:has(+ .color-grid, + .color-rows){margin-bottom:12px}
.color-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));align-items:start;gap:24px 16px}
article{min-width:0}
.color-title{display:flex;align-items:center;width:100%;height:28px;box-sizing:border-box;padding:0 10px;border:0;background:#000;color:#fff;text-align:left;cursor:pointer}
.color-title span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:12px/1.2 monospace}
.color-title.copied{box-shadow:inset 0 -2px var(--gift-light)}
.color-title:hover{background:#252525}.color-title:focus-visible{outline:3px solid var(--gift-light);outline-offset:3px;z-index:1}
.color-preview{height:90px}
.color-rows{display:grid;gap:6px;max-width:900px}
.row{display:grid;grid-template-columns:minmax(70px,110px) repeat(var(--columns),minmax(0,1fr));gap:6px;align-items:stretch}
.row-label,.column-label{font:13px/1.2 Arial,sans-serif;text-transform:capitalize;align-self:center}.column-label{font-size:12px}
.swatch{position:relative;height:48px;padding:0;border:0;cursor:pointer;display:flex;align-items:flex-end}
.swatch span{width:100%;box-sizing:border-box;padding:3px 6px;background:#000c;color:#fff;font:11px/1.2 monospace;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.swatch:hover span{background:#000}.swatch.copied{box-shadow:inset 0 -3px var(--gift-light)}.swatch:focus-visible{outline:3px solid var(--gift-light);outline-offset:3px}
.copy-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.copy-status.copy-error{position:fixed;z-index:2;inset:auto 16px 16px;width:auto;height:auto;padding:12px;background:#000;color:#fff;clip-path:none;font:14px Arial,sans-serif}
</style>
