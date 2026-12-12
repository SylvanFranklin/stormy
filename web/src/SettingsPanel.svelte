<script>
  let { dialog = $bindable(), settings = $bindable(), gameConfig = $bindable(), state: gameState, status, room, adminMode, canUseDivinePower, saveSettings, configPreset, send, onexit, onclearflights, onclearadmin } = $props();
  let query = $state('');
  let noMatches = $state(false);
  const groupSelector = '.game-actions, .settings-section, .game-configuration';
  const itemSelector = '.settings-options label, .config-presets button, .game-actions button, .state-link';
  $effect(() => {
    const needle = query.trim().toLowerCase();
    void [gameState, settings, adminMode, canUseDivinePower];
    if (!dialog) return;
    let shown = 0;
    for (const group of dialog.querySelectorAll(groupSelector)) {
      const heading = group.querySelector('h2, legend')?.textContent.toLowerCase() || '';
      const headingMatch = !needle || heading.includes(needle);
      let groupShown = 0;
      for (const item of group.querySelectorAll(itemSelector)) {
        const match = headingMatch || item.textContent.toLowerCase().includes(needle);
        item.hidden = !match;
        if (match) groupShown++;
      }
      group.hidden = !groupShown && !headingMatch;
      if (!group.hidden) shown++;
    }
    noMatches = !!needle && !shown;
  });
</script>
      <dialog bind:this={dialog} class="settings-dialog" aria-label="Game settings" onclose={() => { query = ''; }} onkeydown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dialog.close(); } }}>
        <button class="close-settings progress-cue" onclick={() => dialog.close()}>Close settings</button>
        <div class="settings-top">
        <header class="settings-header"><h1>Game settings</h1></header>
        <input class="settings-search" type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false" autofocus bind:value={query}>
        </div>
        <div class="settings-scroll"><div class="settings-inner">
        {#if noMatches}<p class="settings-empty">No settings match “{query.trim()}”.</p>{/if}
        {#if (!gameState.lobby || gameState.lobby.host)}<div class="game-actions" aria-label="Game actions">
          {#if gameState.lobby?.host}<button class="reset-game" disabled={status !== 'Connected'} onclick={() => send({type:'reset-game'})}>Reset game</button>{/if}
          <button class="exit-game" onclick={onexit}>Exit game</button>
        </div>{/if}
        <section class="settings-section display-section"><h2>Display &amp; animation</h2><div class="settings-options">
          <label><span><strong>Dark mode</strong></span><input type="checkbox" checked={settings.darkMode} onchange={(event) => { settings.darkMode=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Compact mode</strong></span><input type="checkbox" checked={settings.compactMode} onchange={(event) => { settings.compactMode=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Hide island borders (b)</strong></span><input type="checkbox" checked={settings.hideIslandBorders} onchange={(event) => { settings.hideIslandBorders=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Animate card draws</strong></span><input type="checkbox" checked={settings.animateCardDraws} onchange={(event) => { settings.animateCardDraws=event.currentTarget.checked; if (!settings.animateCardDraws) onclearflights(); saveSettings(); }}></label>
          <label><span><strong>Show phase bar (p)</strong></span><input type="checkbox" checked={settings.showTurnTracker} onchange={(event) => { settings.showTurnTracker=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Show deck tray (d)</strong></span><input type="checkbox" checked={settings.showDeckTray} onchange={(event) => { settings.showDeckTray=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Show turn indicator</strong></span><input type="checkbox" checked={settings.showTurnIndicator} disabled={!settings.showTurnTracker} onchange={(event) => { settings.showTurnIndicator=event.currentTarget.checked; saveSettings(); }}></label>
        </div></section>
        <section class="settings-section board-section"><h2>Board &amp; voyage</h2><div class="settings-options">
          <label><span><strong>Show voyage trails</strong></span><input type="checkbox" checked={settings.showVoyageTrails} onchange={(event) => { settings.showVoyageTrails=event.currentTarget.checked; saveSettings(); }}></label>
          <label class="trail-clearing"><span><strong>Clear voyage trails</strong></span><select aria-label="Clear voyage trails" value={gameState.trailClearing || 'season'} disabled={status !== 'Connected' || (!!gameState.lobby && !gameState.lobby.host)} onchange={(event) => send({type:'set-trail-clearing',choice:event.currentTarget.value})}><option value="season">Every season</option><option value="never">Never</option></select></label>
          <label><span><strong>Highlight seas on hover</strong></span><input type="checkbox" checked={settings.hoverSea} onchange={(event) => { settings.hoverSea=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Animate storm movement</strong></span><input type="checkbox" checked={settings.animateStorm} onchange={(event) => { settings.animateStorm=event.currentTarget.checked; saveSettings(); }}></label>
          <label><span><strong>Highlight storm region</strong></span><input type="checkbox" checked={settings.stormHighlight} onchange={(event) => { settings.stormHighlight=event.currentTarget.checked; saveSettings(); }}></label>
        </div></section>
        <section class="settings-section tools-section"><h2>Testing &amp; tools</h2><div class="settings-options">
          {#if canUseDivinePower}<label><span><strong>Exclude fully implemented theme and hospitality cards and expert tokens (testing)</strong></span><input type="checkbox" checked={!!gameState.excludeImplementedThemes} disabled={status !== 'Connected'} onchange={(event) => send({type:'exclude-implemented-themes',enabled:event.currentTarget.checked})}></label>{/if}
          {#if canUseDivinePower}<label><span><strong>Divine power</strong></span><input type="checkbox" checked={adminMode} onchange={(event) => { settings.adminMode=event.currentTarget.checked; onclearadmin(); saveSettings(); send({type:'set-admin-mode',enabled:settings.adminMode,ignoreStorm:settings.ignoreStorm}); }}></label>
          {#if adminMode}<label><span><strong>Drag Helens</strong></span><input type="checkbox" checked={settings.dragHelens} onchange={(event) => { settings.dragHelens=event.currentTarget.checked; saveSettings(); }}></label><label><span><strong>Ignore storm</strong></span><input type="checkbox" checked={settings.ignoreStorm} onchange={(event) => { settings.ignoreStorm=event.currentTarget.checked; saveSettings(); send({type:'set-admin-mode',enabled:true,ignoreStorm:settings.ignoreStorm}); }}></label>{/if}{/if}
          <label><span><strong>Board geometry overlay</strong></span><input type="checkbox" checked={settings.debugGeometry} onchange={(event) => { settings.debugGeometry=event.currentTarget.checked; saveSettings(); }}></label>
        </div></section>
        {#if (!gameState.lobby || gameState.lobby.host)}
          <section class="settings-section board-section"><h2>Host settings</h2><div class="settings-options"><label><span><strong>Disable trial combat when ships cross paths</strong></span><input type="checkbox" checked={!!gameState.disableTrialCombat} disabled={status !== 'Connected'} onchange={(event) => send({type:'set-disable-trial-combat',enabled:event.currentTarget.checked})}></label><label><span><strong>Advanced trial combat — hit points, combat dice and combat cards instead of a 2d6 differential roll</strong></span><input type="checkbox" checked={!!gameState.advancedTrialCombat} disabled={status !== 'Connected' || !gameState.game} onchange={(event) => send({type:'set-advanced-trial-combat',enabled:event.currentTarget.checked})}></label><label><span><strong>Open play — everyone sees all theme cards, voyage cards and Helens</strong></span><input type="checkbox" checked={!!gameState.openPlay} disabled={status !== 'Connected' || !gameState.game} onchange={(event) => send({type:'set-open-play',enabled:event.currentTarget.checked})}></label><label><span><strong>Count Cyprus as one region</strong></span><input type="checkbox" checked={!!gameState.game?.cyprusOneRegion} disabled={status !== 'Connected' || !gameState.game} onchange={(event) => send({type:'set-cyprus-one-region',enabled:event.currentTarget.checked})}></label></div></section>
          <fieldset class="game-configuration"><legend>Game configuration</legend>
            <p>Applying these settings starts a new game for everyone.</p>
            <div class="config-presets" aria-label="Game presets">
              <button onclick={() => configPreset('normal')}>Normal game</button><button onclick={() => configPreset('voyage')}>Voyage only</button><button onclick={() => configPreset('trade')}>Trade only</button><button onclick={() => configPreset('trial')}>Trial combat only</button>
            </div>
            <div class="settings-options">
              <label><span>Trade</span><input type="checkbox" bind:checked={gameConfig.trade} disabled={gameConfig.trial} onchange={() => { if (!gameConfig.trade && !gameConfig.voyage) gameConfig.voyage=true; }}></label>
              <label><span>Voyage</span><input type="checkbox" bind:checked={gameConfig.voyage} disabled={gameConfig.trial} onchange={() => { if (!gameConfig.voyage) { gameConfig.encounter=false; gameConfig.trade=true; } }}></label>
              <label><span>Simple voyage — draw a random card for each player instead of choosing</span><input type="checkbox" bind:checked={gameConfig.simpleVoyage} disabled={gameConfig.trial || !gameConfig.voyage}></label>
              <label><span>Encounter, Helen and oracle</span><input type="checkbox" bind:checked={gameConfig.encounter} disabled={gameConfig.trial || !gameConfig.voyage}></label>
              <label><span>Experimental: asynchronous encounters — in multiplayer, heroes resolve encounter, oracle, repair and Helen at their own pace, then wait for everyone before the next turn</span><input type="checkbox" bind:checked={gameConfig.asyncEncounters} disabled={gameConfig.trial || !gameConfig.encounter}></label>
              <label><span>Helen phase</span><input type="checkbox" bind:checked={gameConfig.helen} disabled={gameConfig.trial || !gameConfig.encounter}></label>
              <label><span>Theme cards</span><input type="checkbox" bind:checked={gameConfig.themes} disabled={gameConfig.trial}></label>
            </div>
            <button disabled={status !== 'Connected'} onclick={() => { send({type:'configure-game',configuration:{...gameConfig}}); dialog.close(); }}>Start new game with configuration</button>
          </fieldset>
        {/if}
        {#if !gameState.lobby || gameState.lobby.host}<section class="settings-section links-section"><h2>More tools</h2>
        <a class="state-link" href="/color-palette" target="_blank" rel="noopener">Open color palette ↗</a>
        <a class="state-link" href={`/state?room=${encodeURIComponent(room || '')}`} target="_blank" rel="noopener">Open game state viewer ↗</a>
        </section>{/if}
        </div></div>
      </dialog>
<style>
/* The panel fills the board cell of its grid parent (the map or the big ship). */
.settings-dialog{position:relative;inset:auto;grid-area:board;z-index:20;box-sizing:border-box;width:auto;height:auto;min-width:0;min-height:0;max-width:none;max-height:none;margin:0;overflow:hidden;padding:0;background:transparent;border:0;color:var(--ink);font:16px/1.35 Georgia,serif}
.settings-dialog[open]{display:flex;flex-direction:column;animation:settings-fade .16s ease-out}
/* The heading and search stay above the scrolling list and span the whole panel. */
.settings-top{flex:none;padding:28px 20px 12px}
.settings-scroll{box-sizing:border-box;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 20px 48px}
@keyframes settings-fade{from{opacity:0}}
.settings-search{box-sizing:border-box;display:block;width:100%;margin:20px 0 4px;padding:10px 14px;border:2px solid var(--ink);border-radius:0;background:var(--paper);color:var(--ink);font:inherit;outline:none}
.settings-search::placeholder{color:var(--ink-muted);font-style:italic}
.settings-search:focus-visible{outline:none}
.settings-empty{margin:18px 0 0;color:var(--ink-muted);font-style:italic}
[hidden]{display:none!important}
.settings-dialog::backdrop{background:transparent;backdrop-filter:none}
.settings-inner{max-width:760px;margin:0 auto}
.settings-header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:14px;border-bottom:3px solid var(--ink)}
.settings-section h2,.game-configuration legend{display:block;box-sizing:border-box;font:18px/1.3 Georgia,serif}
.settings-header h1{margin:0;color:var(--ink);font-size:34px;font-weight:normal;line-height:1}
.close-settings{position:absolute;top:0;right:0;z-index:1;padding:9px 15px;border:1px solid #000;border-radius:0;background:#000;color:#fff;font:inherit;line-height:normal}
/* The panel takes the place of the map or ship: hide what lies in the same cell. */
:global(:is(.play-area,.combat-layout):has(> .settings-dialog[open]) > :not(.settings-dialog,.deck-area,.cards-and-ship,.standalone-decks)){visibility:hidden}
.game-actions{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0 8px}
.game-actions button,.config-presets button,.game-configuration > button{padding:9px 16px;border:2px solid var(--ink);border-radius:0;background:var(--paper);color:var(--ink);font:inherit}
.game-actions button:not(:disabled):hover{background:var(--paper-deep)}
.game-actions .reset-game{border-color:var(--gift-medium);background:var(--gift-medium);color:var(--paper)}.game-actions .reset-game:not(:disabled):hover{background:color-mix(in srgb,var(--gift-medium),#000 15%)}
.settings-section,.game-configuration{box-sizing:border-box;width:100%;min-width:0;margin:18px 0 0;padding:0;border:0;border-radius:0;background:none}
.display-section{--section-accent:var(--accent);--section-bar:var(--phase-arrival)}.board-section{--section-accent:var(--menelaos-light);--section-bar:var(--menelaos-dark)}.tools-section{--section-accent:var(--odysseus-light);--section-bar:var(--odysseus-dark)}.links-section,.game-configuration{--section-accent:var(--talthybius-light);--section-bar:var(--talthybius-dark)}
.settings-section h2,.game-configuration legend{margin:0;padding:6px 12px;background:var(--section-bar);color:#fff;font-weight:normal}
.game-configuration legend{float:left;width:100%}.game-configuration legend + *{clear:both}
.game-configuration p{margin:0;padding:9px 12px;background:var(--paper);color:var(--ink-muted);font-style:italic}
.config-presets{display:flex;flex-wrap:wrap;gap:6px;padding:9px 12px;background:var(--paper-deep)}.config-presets button{padding:6px 12px;background:transparent;color:var(--ink)}.config-presets button:hover{background:var(--ink);color:var(--paper)}
.game-configuration > button{margin-top:10px;border-color:var(--section-bar);background:var(--section-bar);color:#fff}
.settings-options label{display:flex;align-items:center;gap:14px;padding:9px 12px;background:var(--paper);color:var(--ink);cursor:pointer}.settings-options label:nth-child(even){background:var(--paper-deep)}
.settings-options label:has(input:disabled){opacity:.5;cursor:not-allowed}
.settings-options input{order:-1;appearance:none;width:22px;height:22px;margin:0;border:2px solid var(--ink);border-radius:0;background:transparent;flex:none;cursor:pointer;transition:background-color .15s ease,border-color .15s ease}
.settings-options input:checked{border-color:var(--section-accent);background:var(--section-accent) url("/assets/selection.webp") center / contain no-repeat}
.settings-options input:disabled{cursor:not-allowed}
.settings-options strong{display:block;font-size:16px;font-weight:normal}
.trail-clearing select{order:2;margin-left:auto;font:inherit;padding:4px 8px;border:2px solid var(--ink);border-radius:0;background:var(--paper);color:var(--ink)}
.state-link{display:block;padding:9px 12px;background:var(--paper);color:var(--ink);text-decoration-color:var(--section-accent);text-underline-offset:3px}.state-link + .state-link{background:var(--paper-deep)}.state-link:hover{color:var(--section-bar)}
button{font:inherit;cursor:pointer}button:disabled{opacity:.5;cursor:not-allowed}
button:focus-visible,input:focus-visible,select:focus-visible,.state-link:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
</style>
