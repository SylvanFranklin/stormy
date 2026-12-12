<script>
  import { rememberSeat, rememberedSeats, savedSeat, tabSeat, forgetSeat } from './saved-seats.ts';
  import { connectionClose } from './connection-status.ts';
  import { onMount } from 'svelte';
  import LobbyPanel from './LobbyPanel.svelte';
  import boardImage from './assets/board.webp';
  import { heroColors } from './heroes.ts';
  import BotConfigEditor from './BotConfigEditor.svelte';
  import { BOT_DELAYS, defaultBotConfig } from './bot-config.ts';
  // The Bot lab is a development tool; production builds leave it out.
  const BotLab = import.meta.env.DEV ? import('./BotLab.svelte') : null;
  let gameModule;
  function loadGame() {
    return gameModule ??= import('./App.svelte').catch(error => { gameModule = null; throw error; });
  }
  // Palette key for each seat color.
  const heroNames = heroColors;
  const initialRoom = new URLSearchParams(location.search).get('room');
  // A seat link must match the seat already held by this browser.
  const seatParam = new URLSearchParams(location.search).get('seat');
  let room = $state(initialRoom);
  let name = $state(''), token = $state(''), player = $state(''), status = $state(''), error = $state(''), started = $state(false);
  /** @type {import('../contracts.ts').LobbyView | null} */
  let lobby = $state(null);
  // ?lab=runs or ?lab=training keeps the Bot lab open across reloads (Vite reloads the page after many edits).
  const initialLab = import.meta.env.DEV && new URLSearchParams(location.search).has('lab');
  let screen = $state(initialRoom ? 'join' : initialLab ? 'lab' : 'splash'), inviteInput = $state(''), busy = $state(false), soloStarting = $state(false), soloPending = false;
  let socket, timer;
  let soloCount = $state(2), gameMode = $state('normal'), opponents = $state('bots');
  // Bot games: the seat count, one settings object per seat (seat 1 is used only in demos), and the pause between bot moves.
  let botCount = $state(4), botSeats = $state([0, 1, 2, 3].map(defaultBotConfig)), botDelay = $state(BOT_DELAYS.default);
  /** The start-game action sent once the host's lobby connection opens, and the title shown meanwhile. */
  let pendingStart = null, startTitle = $state('Solo test');
  let editingName = $state(false), newName = $state('');
  /** Games this browser joined, most recently visited first. */
  let sessions = $state(null);
  const title = (text) => String(text || '').replace(/-/g, ' ').replace(/^\w/, c => c.toUpperCase());
  // Saved-game phase tags reuse the in-game phase colors; 'end' is the repair step, 'complete' is game over.
  const savedPhases = {
    welcome:['Setting up','var(--charcoal)','#fff3e1'], paris:['Paris setup','var(--phase-paris-setup)','#fff3e1'],
    'helen-year':['Year','var(--phase-helen)','#fff7e9'], 'pre-voyage':['Voyage','var(--season-color)','var(--season-ink)'],
    voyage:['Voyage','var(--season-color)','var(--season-ink)'], handoff:['Pass play','var(--charcoal)','#fff3e1'],
    hospitality:['Encounter','var(--phase-encounter)','#fff7e9'], end:['Repair','var(--phase-repair)','#fff'],
    upkeep:['Trade','var(--phase-trade)','#6F210A'], complete:['Game over','var(--charcoal)','#fff3e1'],
  };
  const savedPhase = (phase) => savedPhases[phase] || [title(phase), 'var(--charcoal)', '#fff3e1'];
  async function openSaves() {
    selectScreen('resume'); sessions=null;
    try {
      const seats = rememberedSeats(), games = [];
      for (let i = 0; i < seats.length; i += 64) {
        const response = await fetch('/api/sessions', {method:'POST', headers:{'Content-Type':'application/json'},
          body:JSON.stringify({seats:seats.slice(i, i + 64)})});
        if (!response.ok) throw Error();
        games.push(...(await response.json()).sessions);
      }
      sessions = games;
    }
    catch { sessions=[]; error='Could not load saved games.'; }
  }
  async function deleteSave(session) {
    if (busy) return;
    error=''; busy=true;
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(session.id)}`, {
        method:'DELETE', headers:{Authorization:`Bearer ${savedSeat(session.id)}`},
      });
      if (!response.ok) throw Error();
      forgetSeat(session.id);
      sessions = sessions.filter(s => s.id !== session.id);
    }
    catch { error='Could not delete saved game.'; }
    finally { busy=false; }
  }
  async function resume(id, color) {
    if (busy) return;
    error=''; busy=true;
    try {
      const proof = savedSeat(id);
      if (!proof) throw Error('Resume in the browser you joined with.');
      const response=await fetch('/resume',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room:id,token:proof,color})}); const data=await response.json(); if(!response.ok) throw Error(data.error || 'Could not rejoin game');
      room=id; token=data.token; player=data.color; history.replaceState(null,'',`?room=${encodeURIComponent(room)}`); connect();
    } catch(e) { error=e.message; }
    finally { busy=false; }
  }
  if (!window.name.startsWith('stormy-tab-')) window.name='stormy-tab-'+crypto.randomUUID();
  function connect() {
    rememberSeat(room, token);
    // Load gameplay while players gather, rather than delaying the start transition.
    void loadGame().catch(() => {});
    status='Connecting…';
    socket=new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?room=${encodeURIComponent(room)}&token=${encodeURIComponent(token)}&view=lobby`);
    let soloStartSent = false;
    socket.onopen=()=>status='Connected';
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      lobby = message.lobby;
      player = lobby.you;
      if (soloPending && !soloStartSent && lobby.host && !lobby.started) {
        soloStartSent = true;
        socket.send(JSON.stringify(pendingStart));
      }
      if (lobby.started) { soloPending = false; started = true; socket.close(); }
    };
    socket.onclose=event=>{
      if (started) return;
      const close=connectionClose(event); status=close.status;
      if (close.retry) timer=setTimeout(connect,1500);
      else if (event.code === 1008) { back(); token=''; soloStarting=false; error=close.status; }
    };
  }
  onMount(() => {
    if (room && seatParam) void resume(room, seatParam);
    else if (room) {
      token = tabSeat(room) || '';
      if (token) connect();
    }
    return () => { clearTimeout(timer); socket?.close(); };
  });
  /** Create a room and start it at once with this start-game action. */
  function startWith(action, title) { pendingStart=action; startTitle=title; join(true, true); }
  function startSolo() { startWith({type:'start-game',soloCount:gameMode === 'trial' ? 2 : Number(soloCount)}, 'Solo test'); }
  // Seat 1 is the host: a person in a solo game against bots, a bot in a demo.
  function startBots(count, demo) {
    const seats=$state.snapshot(botSeats).slice(0, Number(count));
    startWith({type:'start-game',bots:seats.slice(1),...(demo ? {autoplay:true,hostBot:seats[0]} : {}),botDelay:Number(botDelay)}, demo ? 'Demo game' : 'Solo test');
  }
  async function join(create=false, solo=false) {
    if (busy) return;
    error=''; busy=true; soloStarting=solo;
    try {
      if(create) { const response=await fetch('/room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(gameMode === 'trial' && startTitle === 'Solo test' ? {mode:'trial'} : {})}); if(!response.ok) throw Error('Could not create room'); room=(await response.json()).id; history.replaceState(null,'',`?room=${encodeURIComponent(room)}`); }
      if (!room && !create) {
        const value=inviteInput.trim();
        if (!value) throw Error('Enter an invite link or room ID.');
        try { room=new URL(value, location.origin).searchParams.get('room') || (value.includes('/') || value.includes('?') ? '' : value); } catch { room=''; }
        if (!room) throw Error('Enter a valid invite link or room ID.');
      }
      const response=await fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({room,name})}); const data=await response.json(); if(!response.ok) throw Error(data.error || 'Could not join room');
      token=data.token; player=data.color; soloPending=solo; history.replaceState(null,'',`?room=${encodeURIComponent(room)}`); connect();
    } catch(e) { soloStarting=false; error=e.message; if (!token && screen === 'join' && inviteInput) room=null; }
    finally { busy=false; }
  }
  function selectScreen(next) { error=''; screen=next; if (next === 'lab') history.replaceState(null,'','?lab=runs'); }
  function back() { error=''; room=null; history.replaceState(null,'',location.pathname); screen='splash'; }
  function backFromRoom() {
    clearTimeout(timer);
    if (socket) { socket.onclose=null; socket.close(); socket=null; }
    try { sessionStorage.removeItem(`${window.name}:${room}`); } catch {}
    room=null; token=''; player=''; lobby=null; status=''; error=''; editingName=false;
    history.replaceState(null,'',location.pathname);
    screen='host';
  }
  function exitGame() { soloStarting=false; soloPending=false; started=false; room=null; token=''; player=''; lobby=null; status=''; error=''; editingName=false; screen='splash'; history.replaceState(null,'',location.pathname); }
  // The Bot lab has no back button; Escape returns to the main menu.
  function labKeydown(event) {
    if (event.key === 'Escape' && !token && screen === 'lab' && !event.defaultPrevented && !event.repeat) { event.preventDefault(); back(); }
  }
  let invite = $derived(`${location.origin}/?room=${encodeURIComponent(room || '')}`);
</script>
<svelte:window onkeydown={labKeydown}/>
{#if started}
  {#await loadGame()}
    <main class="lobby"><LobbyPanel><p role="status">Loading game…</p></LobbyPanel></main>
  {:then module}
    {@const App = module.default}
    <App {room} {token} {player} onexit={exitGame}/>
  {:catch loadError}
    <!-- Say what failed (a stale module after a deploy, a syntax error in development) and let the player leave. -->
    <main class="lobby"><LobbyPanel onback={exitGame}><p role="alert">Could not load the game: {loadError?.message || String(loadError)}</p>{#snippet actions()}<button onclick={() => location.reload()}>Retry</button>{/snippet}</LobbyPanel></main>
  {/await}
{:else if !token && screen === 'lab' && BotLab}
  <!-- The Bot lab is a full-page development tool with its own plain styles. -->
  {#await BotLab then module}{@const Lab = module.default}<Lab onback={back}/>{/await}
{:else}
  <main class="lobby">
    {#if soloStarting}
      <LobbyPanel title={startTitle} lede="Setting sail with your crew."><p role="status">{status && status !== 'Connected' ? status : 'Starting game…'}</p>{@render errorMessage()}</LobbyPanel>
    {:else if !token && screen === 'splash'}
      <LobbyPanel title="Stormy Seas Online">
        {@render errorMessage()}
        {#snippet actions()}
          <button class="solo progress-cue" disabled={busy} onclick={() => selectScreen('solo')}>Solo test</button>
          <button class="host progress-cue" onclick={() => selectScreen('host')}>Multiplayer</button>
          <button class="resume progress-cue" onclick={openSaves}>Resume a saved game</button>
          {#if import.meta.env.DEV}<button class="dev" disabled={busy} onclick={() => selectScreen('demo')}>Demo game (development)</button>{/if}
          {#if BotLab}<button class="dev" onclick={() => selectScreen('lab')}>Bot lab (development)</button>{/if}
        {/snippet}
      </LobbyPanel>
    {:else if !token && screen === 'resume'}
      <LobbyPanel title="Resume a game" lede="Games you joined in this browser." onback={back}>
        {#if !sessions}<p role="status">Loading saved games…</p>
        {:else if !sessions.length && !error}<p>No saved games in this browser yet.</p>
        {:else}
          <ul class="saves" aria-label="Saved games">
            {#each sessions as session (session.id)}
              {@const season = ['winter','spring','summer','autumn'].includes(session.season) ? session.season : null}
              {@const [phaseName, phaseColor, phaseInk] = savedPhase(session.phase)}
              <li class="save" class:open-save={session.solo}>
                <div class="board-preview" role="img" aria-label="Board state">
                  <img class="map" src={boardImage} alt="" draggable="false">
                  {#each Object.entries(session.pieces) as [color, pos] (color)}
                    <img class="ship" src={`/assets/tokens/ship-${color === 'orange' ? 'yellow' : color}.webp`} alt="" style:left={`${pos.x * 100}%`} style:top={`${pos.y * 100}%`}>
                  {/each}
                </div>
                <div class="save-info" style:--season-color={season ? `var(--season-${season})` : 'var(--season-winter)'} style:--season-ink={season === 'summer' ? '#171717' : '#fff3e1'}>
                  <span class="save-tags">
                    <span class="tag" class:solo-kind={session.solo}>{session.solo ? 'Solo test' : 'Multiplayer'}</span>
                    {#if season}<span class="tag season-tag">{title(season)}</span>{/if}
                    <span class="tag" style:--tag-color={phaseColor} style:--tag-ink={phaseInk}>{phaseName}</span>
                    {#if session.mode === 'trial'}<span class="tag">Trial combat</span>{/if}
                  </span>
                  <strong>Turn {session.turn ?? 1} of 12</strong>
                  {#if session.solo && session.heroes?.length}<ul class="heroes" aria-label="Heroes and fame">
                    {#each session.heroes as hero (hero.color)}<li title={`${title(heroNames[hero.color])}: ${hero.fame} fame`} aria-label={`${title(heroNames[hero.color])}, ${hero.fame} fame`}><img src={`/assets/tokens/ship-${hero.color === 'orange' ? 'yellow' : hero.color}.webp`} alt="" draggable="false"><span class="hero-fame">{hero.fame}</span></li>{/each}
                  </ul>{/if}
                  {#if session.solo}
                    <button class="seat" disabled={busy} onclick={() => resume(session.id)} aria-label={`Resume solo test, turn ${session.turn ?? 1}`}>Resume</button>
                  {:else}
                    {#if session.others.length}<span class="others">With {session.others.join(', ')}</span>{/if}
                    <button class="seat" disabled={busy} onclick={() => resume(session.id)}>
                      <span class="dot" style:background={`var(--${heroNames[session.seat.color]}-light)`}></span>Resume as {session.seat.name}
                    </button>
                  {/if}
                </div>
                {#if session.host}
                  <button class="delete-save" disabled={busy} onclick={() => deleteSave(session)} title="Delete this saved game" aria-label={`Delete saved game, turn ${session.turn ?? 1}`}>Delete</button>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {@render errorMessage()}
      </LobbyPanel>
    {:else if !token && screen === 'solo'}
      {@const bots = gameMode !== 'trial' && opponents === 'bots'}
      <div class="stage">
        <LobbyPanel title="Solo test" lede={bots ? 'You take the first seat; bots take the others.' : 'Control every seat yourself to test the game.'} onback={back}>
          <label>Game type<select bind:value={gameMode}><option value="normal">Full game</option><option value="trial">Trial combat only</option></select></label>
          {#if gameMode !== 'trial'}
            <label>Number of players<select bind:value={soloCount}><option value={2}>2 players</option><option value={3}>3 players</option><option value={4}>4 players</option></select></label>
            <label>Other seats<select bind:value={opponents}><option value="bots">Bots play them</option><option value="self">I control every seat</option></select></label>
            {#if bots}{@render delaySlider()}{/if}
          {/if}
          {@render errorMessage()}
          {#snippet actions()}<button class="solo progress-cue" disabled={busy} onclick={() => bots ? startBots(soloCount, false) : startSolo()}>Start test</button>{/snippet}
        </LobbyPanel>
        {#if bots}{@render botSettings(Number(soloCount), 1)}{/if}
      </div>
    {:else if !token && screen === 'demo' && import.meta.env.DEV}
      <div class="stage">
        <LobbyPanel title="Demo game" lede="Bots take every seat. You watch each bot’s cards as it decides. A new game starts 15 seconds after each game ends." onback={back}>
          <label>Number of players<select bind:value={botCount}><option value={2}>2 players</option><option value={3}>3 players</option><option value={4}>4 players</option></select></label>
          {@render delaySlider()}
          {@render errorMessage()}
          {#snippet actions()}<button class="demo progress-cue" disabled={busy} onclick={() => startBots(botCount, true)}>Start demo</button>{/snippet}
        </LobbyPanel>
        {@render botSettings(Number(botCount), 0)}
      </div>
    {:else if !token}
      <LobbyPanel title={screen === 'host' ? 'Host a game' : 'Join a game'} lede={screen === 'host' ? 'Looking to join a game? Ask the host for a link.' : 'Enter your name to join the crew.'} onback={back}>
        <form id="lobby-form" onsubmit={(event) => { event.preventDefault(); join(screen === 'host'); }}>
          <label>Your name<input bind:value={name} maxlength="24" placeholder="Your name"></label>
          {#if screen === 'host'}<label>Game type<select bind:value={gameMode}><option value="normal">Full game</option><option value="trial">Trial combat only</option></select></label>{/if}
          {#if screen === 'join' && !room}<label>Invite link or room ID<input bind:value={inviteInput} placeholder="Paste an invite link or room ID"></label>{/if}
        </form>
        {@render errorMessage()}
        {#snippet actions()}<button type="submit" class={screen === 'host' ? 'host progress-cue' : 'join progress-cue'} form="lobby-form" disabled={busy}>{screen === 'host' ? 'Create room' : 'Join game'}</button>
          {#if screen === 'join' && room && savedSeat(room)}<button class="resume" disabled={busy} onclick={() => resume(room)}>Resume my seat</button>{/if}
        {/snippet}
      </LobbyPanel>
    {:else}
      <LobbyPanel title="Gather your crew" lede={status} onback={lobby?.host ? backFromRoom : null}>
        <label>Invite link<span class="invite"><input readonly value={invite} onclick={e=>e.currentTarget.select()}><button class="secondary" onclick={() => navigator.clipboard.writeText(invite)}>Copy</button></span></label>
        <h2>Crew · {lobby?.seats.length || 0} / {lobby?.mode === 'trial' ? 2 : 4}</h2><ul>{#each lobby?.seats || [] as seat}<li><span class="dot" style:background={`var(--${heroNames[seat.color]}-light)`}></span>{seat.name} {seat.color === player ? '(you)' : ''}</li>{/each}</ul>
        {#if editingName}
          <form class="rename" onsubmit={(event) => { event.preventDefault(); if (newName.trim() && status === 'Connected') { socket.send(JSON.stringify({type:'rename-player',name:newName})); editingName=false; } }}>
            <label>Your name<input onkeydown={(event) => { if (event.key === 'Escape') { event.preventDefault(); editingName=false; } }} bind:value={newName} maxlength="24" required></label>
            <span class="rename-actions"><button type="submit" disabled={status !== 'Connected' || !newName.trim()}>Save name</button><button type="button" class="secondary" onclick={() => editingName=false}>Cancel</button></span>
          </form>
        {/if}
        {@render errorMessage()}
        {#snippet actions()}
          {#if !editingName}<button class="secondary" disabled={status !== 'Connected' || !lobby} onclick={() => { newName=lobby.seats.find(seat => seat.color === player)?.name || ''; editingName=true; }}>Change your name</button>{/if}
          {#if lobby?.host}<button class="progress-cue" disabled={status !== 'Connected' || editingName || (lobby?.mode === 'trial' && lobby.seats.length !== 2)} onclick={() => socket.send(JSON.stringify({type:'start-game'}))}>Start game</button>{:else}<button disabled>Waiting for host</button>{/if}
        {/snippet}
      </LobbyPanel>
    {/if}
  </main>
{/if}
{#snippet errorMessage()}{#if error}<p class="error" role="alert">{error}</p>{/if}{/snippet}
{#snippet delaySlider()}<label>Bot move delay: {(botDelay / 1000).toFixed(1)} s<input type="range" min={BOT_DELAYS.min} max={BOT_DELAYS.max} step="100" bind:value={botDelay}></label>{/snippet}
<!-- Bot settings sit in a second panel beside the centered one, so the main panel never moves. -->
{#snippet botSettings(count, first)}
  <aside class="side" aria-label="Bot settings">
    <h2>Bot settings</h2>
    <div class="side-grid">
      {#each botSeats.slice(first, count) as _, offset (first + offset)}
        <BotConfigEditor bind:config={botSeats[first + offset]} label={first ? `Bot ${offset + 1}` : `Seat ${offset + 1}`} open/>
      {/each}
    </div>
  </aside>
{/snippet}
<style>
  :global(body){margin:0}
  /* Panels hang from a fixed top line, not the centre, so a taller step does not move the heading or buttons. */
  .lobby{min-height:100dvh;display:grid;justify-items:center;align-items:start;box-sizing:border-box;background:#c8deef url("/assets/sea-texture.webp") center / 459px auto repeat;color:#171717;padding:clamp(24px,10dvh,120px) 24px 24px;font-family:Georgia,serif}
  p{color:#38342d;line-height:1.5}
  label{display:grid;gap:8px;margin:16px 0 12px}
  input,select{box-sizing:border-box;padding:12px;border:1px solid #000;border-radius:0;background:#fffdf2;color:#171717;min-width:0;font:inherit}
  input:focus,select:focus{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent);outline:none}
  /* Buttons follow the in-game action buttons: solid season and phase colours.
     Each splash choice keeps its colour on the step it leads to. */
  button{--action-color:var(--season-summer);--action-ink:#fff;padding:12px 18px;text-align:center;background:var(--action-color);color:var(--action-ink);border:1px solid var(--action-color);border-radius:0;font:inherit;cursor:pointer}
  /* Cued buttons lighten on hover instead (button-selection.css). */
  button:not(:disabled):not(.progress-cue):hover{background:color-mix(in srgb,var(--action-color),black 12%);border-color:color-mix(in srgb,var(--action-color),black 12%)}
  .host{--action-color:var(--season-summer);--action-ink:#171717}
  .solo{--action-color:var(--season-spring);--action-ink:#fff3e1}
  .demo{--action-color:var(--phase-helen);--action-ink:#fff7e9}
  /* Development-only entries: gray, so they never pass for player options. */
  .dev{--action-color:#6f6f6f;--action-ink:#fff}
  /* Button labels stay on one line. */
  button{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .stage{position:relative;width:min(100%,460px);display:grid}
  .side{position:absolute;top:0;left:calc(100% + 24px);box-sizing:border-box;width:clamp(300px,calc(50vw - 230px - 48px),640px);max-height:calc(100dvh - clamp(24px,10dvh,120px) - 24px);overflow:auto;background:#FCF8E7;border:7px solid #000;padding:16px 20px;box-shadow:0 18px 50px #0006}
  .side h2{margin:0 0 4px;font-size:1.3rem;font-weight:normal}
  .side-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:0 14px}
  /* Too narrow for a panel beside the main one: stack it below. */
  @media(max-width:1150px){.side{position:static;width:100%;max-height:none;margin-top:24px}}
  input[type=range]{padding:0;border:0;background:none;accent-color:var(--season-spring)}
  .join{--action-color:var(--season-winter);--action-ink:#fff3e1}
  .resume{--action-color:var(--season-winter);--action-ink:#fff}
  .saves{max-height:calc(100dvh - clamp(24px,10dvh,120px) - 260px);overflow:auto;scrollbar-width:none;display:grid;gap:18px}.saves::-webkit-scrollbar{display:none}
  /* Extend the solo resume button across its row, leaving Delete independent. */
  .save.open-save{position:relative}
  .open-save .seat::after{content:'';position:absolute;inset:0}
  .open-save .delete-save{position:relative}
  .save.open-save:hover{background:#0000000a}
  /* Saves fit the standard panel width: board and Delete on the left, details on the right. */
  .save{display:grid;grid-template-columns:120px minmax(0,1fr);grid-template-areas:"board info" "delete info";grid-template-rows:auto 1fr;gap:8px 16px;align-items:start;padding:4px 0 14px;border-bottom:1px solid #0003}
  .save .board-preview{grid-area:board}.save .save-info{grid-area:info}.save .delete-save{grid-area:delete;justify-self:start}
  .board-preview{position:relative;border:2px solid #000;line-height:0;overflow:hidden}
  .board-preview .map{width:100%;display:block}
  .board-preview .ship{position:absolute;width:9%;transform:translate(-50%,-50%);filter:drop-shadow(0 0 1px #000)}
  .save-info{display:grid;gap:4px;line-height:1.3}
  .save-info span{font-size:.9rem;color:#38342d}
  .save-tags{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:2px}
  .save-info .tag{--tag-color:var(--season-winter);--tag-ink:#fff3e1;padding:2px 6px;border:2px solid #000;background:var(--tag-color);color:var(--tag-ink);font-size:.68rem;font-weight:bold;letter-spacing:.05em;text-transform:uppercase;white-space:nowrap}
  .save-info .tag.solo-kind{--tag-color:var(--season-spring)}
  .save-info .tag.season-tag{--tag-color:var(--season-color);--tag-ink:var(--season-ink)}
  .heroes{display:flex;flex-wrap:wrap;gap:8px 12px;margin-top:6px}
  .heroes li{position:relative;width:40px;height:40px;padding:0}
  .heroes img{display:block;width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 1px 2px #0006)}
  .save-info .hero-fame{position:absolute;top:-6px;right:-8px;display:grid;place-items:center;min-width:1.9em;height:1.9em;padding:0 3px;box-sizing:border-box;border:2px solid #fff;border-radius:999px;background:var(--fame-color);color:#fff;font:700 .72rem/1 Arial,sans-serif}
  .others{overflow-wrap:anywhere}
  .seat{justify-self:start;max-width:100%;white-space:normal;overflow-wrap:anywhere;--action-color:var(--charcoal);--action-ink:#fff3e1;padding:6px 10px;font-size:.85rem;display:inline-flex;align-items:center}
  .delete-save{--action-color:var(--phase-arrival);--action-ink:#fff3e1;padding:6px 10px;font-size:.85rem}
  .seat .dot{flex-shrink:0;width:10px;height:10px;margin-right:6px}
  button:disabled{opacity:.45;cursor:not-allowed}
  .secondary{--action-color:var(--charcoal);--action-ink:#fff3e1}
  .invite{display:grid;grid-template-columns:1fr auto}
  .invite button{text-align:center}
  .rename-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px}
  .error{color:#8a1f12}
  h2{font-size:1rem;margin:24px 0 4px}
  ul{padding:0;margin:0;list-style:none}
  li{padding:8px 0}
  .dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:10px;border:1px solid #000}
</style>
