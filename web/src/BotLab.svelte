<script>
  // Development tool: run all-bot games one after another and compare the seats' results.
  import { onDestroy } from 'svelte';
  import { flip } from 'svelte/animate';
  import BotConfigEditor from './BotConfigEditor.svelte';
  import FameSources from './FameSources.svelte';
  import TrainingLab from './TrainingLab.svelte';
  import { isEvolutionary, botLabel, defaultBotConfig } from './bot-config.ts';
  import { heroColors, heroNames, playerColors } from './heroes.ts';
  let { onback } = $props();
  // The Training tab covers both PPO and Captain.
  // Remember a selected past run across reloads. An unpinned Bot runs tab follows the latest job.
  const initial = new URLSearchParams(location.search), jobId = Number(initial.get('job'));
  let tab = $state(initial.get('lab') === 'training' ? 'training' : 'runs');
  let seatCount = $state(4), games = $state(100), error = $state('');
  let seats = $state([0, 1, 2, 3].map(defaultBotConfig));
  // Each seat's bot picks this hero at hero selection (by color); seats start with different heroes.
  let heroes = $state(playerColors.slice(0, 4));
  /** The hero a seat played: from the game itself when known, else the one it was set to pick. */
  // Two-seat games use Paris and Menelaos only (src/hero-selection.ts).
  const heroChoices = $derived(Number(seatCount) === 2 ? ['yellow', 'green'] : playerColors);
  const parisMissing = $derived(!heroes.slice(0, Number(seatCount)).includes('yellow'));
  $effect(() => { if (Number(seatCount) === 2) heroes = ['yellow', 'green', ...heroes.slice(2)]; });
  const heroOf = (seat, color) => heroNames[color ?? job?.heroes?.[seat]] ?? '';
  // job: the run on screen; runs: past runs kept by the server (newest first); viewing: a chosen past run id.
  let job = $state(null), runs = $state([]), viewing = $state(Number.isSafeInteger(jobId) && jobId > 0 ? jobId : null), timer;
  let boardHeight = $state(0), availableWidth = $state(0), gamesWidth = $state(0);
  $effect(() => {
    const params = new URLSearchParams(location.search);
    params.set('lab', tab);
    if (tab !== 'training') params.delete('run');
    if (tab === 'runs' && viewing) params.set('job', String(viewing)); else params.delete('job');
    history.replaceState(null, '', '?' + params);
  });
  const running = $derived(job?.status === 'running');
  const finished = $derived((job?.results || []).filter(game => !game.error));
  const completed = $derived(finished.filter(game => game.result === 'complete'));
  function total(key) {
    const players = completed.flatMap(game => game.players);
    return players.length && players.every(player => Number.isFinite(player[key]))
      ? players.reduce((sum, player) => sum + player[key], 0).toLocaleString() : '–';
  }
  const missingChoices = $derived(completed.some(game => game.players.some(player => player.choseExit == null)));
  const choiceHint = 'The ship chose a route to an exit at least once, even if a storm interrupted it.';
  const exitHint = 'The ship left the map before the game ended.';
  // Older workers saved the outcome only. Missing data and unfinished games never count as a No.
  function exitRate(seat, key) {
    const known = completed.filter(game => typeof game.players[seat]?.[key] === 'boolean');
    const yes = known.filter(game => game.players[seat][key]).length;
    return known.length
      ? {text: Math.round(100 * yes / known.length) + '%', title: `${yes} of ${known.length} completed games`}
      : {text: '–', title: 'No completed games with this information'};
  }
  const answer = (game, value) => game.result !== 'complete' || value == null ? '–' : value ? 'Yes' : 'No';
  const mean = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  const stat = (seat, key) => mean(finished.map(game => Number(game.players[seat]?.[key]) || 0));
  function recordedMean(seat, key) {
    const values = finished.map(game => game.players[seat]?.[key]).filter(Number.isFinite);
    return values.length ? mean(values).toFixed(1) : '–';
  }
  const rate = (seat, test) => finished.length ? Math.round(100 * finished.filter(game => test(game.players[seat])).length / finished.length) : 0;
  const summary = $derived((job?.seats || []).map((config, seat) => ({
    seat, config, fame: stat(seat, 'fame'), shipGifts: stat(seat, 'shipGifts'), alliances: stat(seat, 'alliances'), visited: stat(seat, 'visited'),
    sacked: recordedMean(seat, 'sacked'), played: recordedMean(seat, 'themesPlayed'), hand: recordedMean(seat, 'themeCards'),
    damage: stat(seat, 'damage'), wrecked: rate(seat, player => player?.shipwrecked), helen: rate(seat, player => player?.helen === 'helen'),
    choseExit: exitRate(seat, 'choseExit'), exited: exitRate(seat, 'exited'),
    wins: finished.length ? Math.round(100 * finished.filter(game => game.players[seat]?.fame === Math.max(...game.players.map(player => player.fame))).length / finished.length) : 0,
  })));
  // Leaderboard: seats by mean final fame, best first; before any game ends, seat order with placeholders.
  const ranked = $derived(summary.toSorted((a, b) => b.fame - a.fame || a.seat - b.seat));
  /** Call the lab endpoint; any failure becomes an error message that says what to do. */
  async function call(method, body, query = '') {
    let response;
    try { response = await fetch('/api/dev/bot-lab' + query, {method, ...(body ? {headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)} : {})}); }
    catch (cause) { throw Error(`The room server did not answer (${cause.message}). Is bun run dev running?`); }
    const text = await response.text(), data = (() => { try { return JSON.parse(text); } catch { return null; } })();
    if (response.status === 404) throw Error('The room server has no Bot lab: it was started without STORMY_DEV_TOOLS=1. Stop bun run dev and start it again (scripts/dev.js sets it).');
    if (!response.ok) throw Error(`The room server refused the run (HTTP ${response.status}): ${data?.error || text.slice(0, 200) || 'no reason given'}`);
    if (!data) throw Error(`The room server sent an answer that is not JSON (HTTP ${response.status}).`);
    return data;
  }
  async function refresh() {
    const requested = viewing;
    try {
      const data = await call('GET', undefined, viewing ? `?id=${viewing}` : '');
      if (requested !== viewing) return;
      if (viewing && !data.job) { viewing = null; return refresh(); }
      // Keep what is on screen if the server has nothing (for example a server with no saved runs).
      if (data.job) job = data.job;
      runs = data.runs || [];
      error = '';
    } catch (cause) { error = cause.message; }
    clearTimeout(timer);
    // Fast while running, so live fame moves smoothly.
    if (job?.status === 'running') timer = setTimeout(refresh, 400);
  }
  async function start() {
    error = '';
    viewing = null;
    try { job = (await call('POST', {games: Number(games), seats: $state.snapshot(seats).slice(0, Number(seatCount)), heroes: $state.snapshot(heroes).slice(0, Number(seatCount))})).job; refresh(); }
    catch (cause) { error = cause.message; }
  }
  async function cancel() { try { await call('DELETE'); } catch (cause) { error = cause.message; } refresh(); }
  refresh();
  onDestroy(() => clearTimeout(timer));
  const fixed = (value) => value.toFixed(1);
  // gallery: the past runs replace the results until one is picked.
  let gallery = $state(false);
  function show(id) { viewing = id === runs[0]?.id ? null : id; gallery = false; refresh(); }
  // Live games: seats sorted by fame (leader first); the bar is scaled to the leader.
  const live = $derived((job?.live || []).toSorted((a, b) => a.game - b.game).map(game => {
    // Before the first PROGRESS line, show every seat at 0.
    const players = (game.players.length ? game.players : (job.seats || []).map((_, seat) => ({seat, fame: 0}))).toSorted((a, b) => b.fame - a.fame || a.seat - b.seat);
    return {...game, players, top: Math.max(1, ...players.map(player => player.fame))};
  }));
  // Hero colors are the strong emphasis; the difficulty shows as a plain number.
  const heroTone = (color) => heroColors[color] ? {color: `var(--${heroColors[color]}-dark)`, ink: '#171717'} : {color: '#414141', ink: '#fff'};
  const seatColor = (seat) => finished.at(-1)?.players[seat]?.color ?? job?.heroes?.[seat];
  const model = config => config?.policy === 'Captain' ? 'Evolutionary' : config?.policy && !isEvolutionary(config.policy) ? 'PPO' : botLabel(config);
  let detail = $state('play');
  const commerceColumns = [
    ['offers','Offers sent','Proposals made to another hero'],
    ['trades','Accepted','Offers this hero accepted, counted once per swap'],
    ['transfers','Transfers','Gifts moved between this hero’s own palaces'],
    ['purchases','Oracle buys','Theme cards purchased at the Oracle'],
    ['paidRolls','Paid rolls','Diplomacy rolls paid for with gifts'],
    ['payments','With ally gifts','Paid rolls that used at least one allied gift'],
  ];
  function seatTotal(seat, key) {
    const values = completed.map(game => game.players[seat]?.[key]);
    return values.length && values.every(Number.isFinite) ? values.reduce((a,b) => a+b,0) : '–';
  }
  const level = (seat) => model(job?.seats[seat]);
  const when = (iso) => iso ? new Date(iso).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) : '';
</script>

<div class="lab">
  <header>
    <button class="back" onclick={onback}>← Back</button>
    <div class="tabs" role="tablist">
      <button role="tab" class:on={tab === 'runs'} aria-selected={tab === 'runs'} onclick={() => tab = 'runs'}>Bot runs</button>
      <button role="tab" class:on={tab === 'training'} aria-selected={tab === 'training'} onclick={() => tab = 'training'}>Training</button>
    </div>
    {#if tab === 'runs' && runs.length > 1}<button class="toggle" class:on={gallery} aria-pressed={gallery} onclick={() => gallery = !gallery}>{gallery ? 'Show results' : `Past runs (${runs.length})`}</button>{/if}
  </header>
  {#if tab === 'training'}<TrainingLab/>{:else}
  <div class="body">
  <section class="settings">
  <div class="params">
    <label>Seats<select bind:value={seatCount} disabled={running}><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option></select></label>
    <label>Games<input type="number" min="1" max="1000" bind:value={games} disabled={running}></label>
    {#if running}<button class="cancel" onclick={cancel}>Cancel run</button>{:else}<button class="run progress-cue" onclick={start}>Run {games} games</button>{/if}
  </div>
  {#if parisMissing}<p class="note">Paris is always in play: the last bot to pick takes him.</p>{/if}
  <div class="seats">
    {#each seats.slice(0, seatCount) as _, index (index)}
      <div class="seat">
        <label class="hero">Hero<select bind:value={heroes[index]} disabled={running}>{#each heroChoices as color (color)}<option value={color}>{heroNames[color]}</option>{/each}</select></label>
        <BotConfigEditor bind:config={seats[index]} label={`Seat ${index + 1} · ${heroNames[heroes[index]]}`} accent={heroTone(heroes[index])}/>
      </div>
    {/each}
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
  <section class="results">
  {#if !job}<p class="empty">No runs yet. Set up the seats and press Run.</p>{/if}
  {#if gallery}
    <div class="gallery">
      {#each runs as run (run.id)}
        <button class="card" class:current={run.id === job?.id} onclick={() => show(run.id)}>
          <span class="card-head"><b>Run {run.id}</b><span>{when(run.started)}</span></span>
          <span class="card-sub">{run.done}/{run.games} games · {run.status}</span>
          {#each (run.lineup || []).map((seat, index) => ({...seat, index})).toSorted((a, b) => (b.fame ?? -1) - (a.fame ?? -1)) as seat (seat.index)}
            <span class="card-row"><span class="who"><span class="tag" style:--tone={heroTone(seat.hero).color} style:--tone-ink={heroTone(seat.hero).ink}>{heroNames[seat.hero] ?? `Seat ${seat.index + 1}`}</span></span><span class="muted">{model(seat)}</span><span class="fame">{seat.fame == null ? '–' : fixed(seat.fame)}</span></span>
          {/each}
        </button>
      {/each}
    </div>
  {:else if job}
    <div class="overview">
      <h2 title="{job.parallel ?? 1} games at once">Run {job.id} · {job.status} · {job.results.length}/{job.games}</h2>
      <span>{completed.length} completed</span>
      {#if completed.length}
        <span><b>{total('sacked')}</b> palaces sacked</span>
        <span><b>{total('themesPlayed')}</b> themes played</span>
        <span><b>{fixed(mean(completed.map(game => game.turn)))}</b> turns/game</span>
      {/if}
    </div>
    {#if summary.length}
      <div class="board table-scroll" bind:offsetHeight={boardHeight}>
      <table class="summary" class:pending={!finished.length}>
        <thead><tr><th>Seat</th><th>Bot</th><th>Hero</th><th>Fame</th><th>Most fame</th>
          <th title={choiceHint}>Chose exit</th><th title={exitHint}>Left map</th>
          <th title="Gifts aboard at game end">Gifts</th><th>Alliances</th><th title="Palaces visited">Visited</th><th title="Palaces marked sacked by this hero at game end">Sacked</th>
          <th title="Theme cards played per game">Themes played</th><th title="Theme cards left in hand">In hand</th><th>Damage</th><th>Wrecked</th><th title="Holds Helen at game end">Helen</th></tr></thead>
        <tbody>{#each ranked as row (row.seat)}<tr>
          <td>{row.seat + 1}</td><td title={row.config.policy}>{model(row.config)}</td><td><span class="tag" style:--tone={heroTone(seatColor(row.seat)).color} style:--tone-ink={heroTone(seatColor(row.seat)).ink}>{heroOf(row.seat, seatColor(row.seat))}</span></td>
          {#if finished.length}<td>{fixed(row.fame)}</td><td>{row.wins}%</td>
          <td title={row.choseExit.title}>{row.choseExit.text}</td><td title={row.exited.title}>{row.exited.text}</td>
          <td>{fixed(row.shipGifts)}</td>
          <td>{fixed(row.alliances)}</td><td>{fixed(row.visited)}</td><td>{row.sacked}</td><td>{row.played}</td><td>{row.hand}</td><td>{fixed(row.damage)}</td><td>{row.wrecked}%</td><td>{row.helen}%</td>
          {:else}{#each Array(13) as _, cell (cell)}<td><span class="slot"></span></td>{/each}{/if}
        </tr>{/each}</tbody>
      </table>
      </div>
      <FameSources games={completed} seats={job.seats} {model}/>
      {#if missingChoices}<p class="note">Earlier games recorded whether ships left the map. A dash marks an unavailable result.</p>{/if}
    {/if}
    {#if live.length}
      <div class="live">
        {#each live as game (game.game)}
          <div class="game">
            <h3>Game {game.game} · turn {game.turn ?? '–'} · {game.phase ?? 'setup'} · {game.seconds.toFixed(2)} s</h3>
            {#each game.players as player (player.seat)}
              <div class="row" animate:flip={{duration: 400}}>
                <span class="who"><span class="tag" style:--tone={heroTone(player.color ?? seatColor(player.seat)).color} style:--tone-ink={heroTone(player.color ?? seatColor(player.seat)).ink}>{heroOf(player.seat, player.color)}</span> <span class="muted">seat {player.seat + 1} · {level(player.seat)}</span></span><span class="fame">{player.fame}</span>
                <span class="track"><span class="bar" style:width="{100 * player.fame / game.top}%" style:--tone={heroTone(player.color ?? seatColor(player.seat)).color}></span></span>
              </div>
            {/each}
          </div>
        {/each}
      </div>
    {/if}
    <div class="tabs details">
      {#each [['play','Palaces & themes'],['exit','Exits'],['ship','Ship & alliances'],['trade','Trade & spending']] as option}
        <button class:on={detail === option[0]} aria-pressed={detail === option[0]} onclick={() => detail = option[0]}>{option[1]}</button>
      {/each}
    </div>
    {#if detail === 'trade'}
      <div class="table-scroll">
        <table class="commerce">
          <caption>Completed game totals · swaps count once for the accepting hero</caption>
          <thead><tr><th>Seat</th><th>Bot</th>{#each commerceColumns as [,label,hint]}<th title={hint}>{label}</th>{/each}</tr></thead>
          <tbody>
            {#each job.seats as config, seat}
              <tr><td>{seat+1} <span class="tag" style:--tone={heroTone(seatColor(seat)).color} style:--tone-ink={heroTone(seatColor(seat)).ink}>{heroOf(seat,seatColor(seat))}</span></td>
              <td title={config.policy}>{model(config)}</td>
              {#each commerceColumns as [key]}<td>{seatTotal(seat,key)}</td>{/each}</tr>
            {/each}
          </tbody>
          <tfoot><tr><th colspan="2">All seats</th>{#each commerceColumns as [key]}<th>{total(key)}</th>{/each}</tr></tfoot>
        </table>
      </div>
    {/if}
    <div class="table-scroll" bind:clientWidth={availableWidth} class:fits={gamesWidth <= availableWidth}>
    <table class="games" bind:offsetWidth={gamesWidth}>
      <thead style:top="{boardHeight}px">
        <tr><th rowspan="2">Game</th><th rowspan="2">Result</th><th rowspan="2">Turn</th><th rowspan="2">Time</th>
          {#each job.seats as _, seat}
            <th colspan="3" scope="colgroup" class="group"><span class="tag" style:--tone={heroTone(seatColor(seat)).color} style:--tone-ink={heroTone(seatColor(seat)).ink}>{heroOf(seat, seatColor(seat)) || `Seat ${seat + 1}`}</span></th>
          {/each}
        </tr>
        <tr class="metrics">{#each job.seats as _}
          <th scope="col" class="group">Fame</th>
          {#if detail === 'play'}<th title="Palaces sacked at game end">Sacked</th><th title="Theme cards played">Played</th>
          {:else if detail === 'trade'}<th title="Trade offers accepted">Swaps</th><th title="Oracle buys plus paid diplomacy rolls">Payments</th>
          {:else if detail === 'ship'}<th>Damage</th><th>Allies</th>
          {:else}<th scope="col" title={choiceHint}>Chose exit</th><th scope="col" title={exitHint}>Left map</th>{/if}
        {/each}</tr>
      </thead>
      <tbody>{#each job.results as game, index (index)}<tr>
        <td title={game.seed != null ? `Replay seed ${game.seed}` : ''}>{game.game ?? index + 1}</td>
        {#if game.error}<td colspan={3 + 3 * job.seats.length} class="error">{game.error}</td>
        {:else}<td class:stall={game.stall} title={game.stall ? `${game.stall.where}\nactive: ${game.stall.active}\n${game.stall.botLines.join('\n')}\n${game.stall.file}` : ''}>{game.result}{#if game.stall} at {game.stall.where}{/if}</td><td>{game.turn ?? '–'}</td><td>{game.seconds.toFixed(2)} s</td>
          {#each game.players as player (player.seat)}
            {@const hero = heroOf(player.seat, player.color)}
            <td class="group" title={hero}>{player.fame}{#if player.color && player.color !== seatColor(player.seat)} <span class="hero-name">{hero}</span>{/if}</td>
            {#if detail === 'play'}<td>{player.sacked ?? '–'}</td><td>{player.themesPlayed ?? '–'}</td>
            {:else if detail === 'trade'}<td>{player.trades ?? '–'}</td><td>{player.purchases == null ? '–' : player.purchases + player.paidRolls}</td>
            {:else if detail === 'ship'}<td>{player.damage}</td><td>{player.alliances}</td>
            {:else}<td title={hero} class:muted={!player.choseExit}>{answer(game, player.choseExit)}</td>
            <td title={hero} class:muted={!player.exited}>{answer(game, player.exited)}</td>{/if}
          {/each}
        {/if}
      </tr>{/each}</tbody>
    </table>
    </div>
  {/if}
  </section>
  </div>
  {/if}
</div>

<style>
  /* Styled like typst/production/print-on-demand.typ: black page, white monospace text, striped rows.
     Only the difficulty tags keep their game colors. */
  .lab{--mono:"DejaVu Sans Mono",Menlo,"Courier New",monospace;--band:#232323;--header:#414141;
    --editor-text:#fff;--editor-muted:#a1a1a1;--editor-fill:#000;
    box-sizing:border-box;min-height:100dvh;padding:20px;background:#000;color:#fff;font:13px/1.45 var(--mono)}
  .lab :global(*){font-family:var(--mono)}
  header{display:grid;grid-template-columns:auto auto auto 1fr;align-items:baseline;gap:6px 16px;margin-bottom:20px}
  header p{grid-column:1/-1;margin:0;color:#a1a1a1}
  h1{margin:0;font-size:20px;font-weight:bold;text-transform:uppercase;letter-spacing:.08em}
  .back{height:auto;padding:2px 0;background:none;color:#fff;border:0;text-decoration:underline;text-underline-offset:3px}
  .body{display:grid;grid-template-columns:clamp(232px,18vw,280px) minmax(0,1fr);gap:18px;align-items:start}
  .table-scroll{overflow-x:auto}
  /* Keep the hero labels under the leaderboard when the table fits the viewport. */
  .table-scroll.fits{overflow:visible}
  .fits .games thead{position:sticky;z-index:1}
  .settings{position:sticky;top:24px;max-height:calc(100dvh - 140px);overflow:auto;scrollbar-width:none}
  .settings::-webkit-scrollbar{display:none}
  /* Hide the page scrollbar too; the wheel and touch still scroll. */
  :global(html:has(.lab)){scrollbar-width:none}
  :global(html:has(.lab)::-webkit-scrollbar){display:none}
  label{display:grid;gap:4px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#a1a1a1}
  input,select{box-sizing:border-box;height:32px;padding:0 8px;border:1px solid var(--header);border-radius:0;background:#000;color:#fff;min-width:0;font-size:13px}
  button{height:32px;padding:0 14px;border-radius:0;border:1px solid #fff;font-size:13px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .params{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:end;margin-bottom:14px}
  .params button{grid-column:1/-1}
  .run{background:#fff;color:#000}
  .run:hover{background:#d4d4d4}
  .cancel{background:#000;color:#fff}
  .seats{display:grid;gap:8px}
  .error{margin:12px 0 0;padding:8px 12px;border-left:4px solid #ef4444;background:var(--band);color:#fca5a5}
  .empty{margin:0;color:#a1a1a1}
  .overview{display:flex;align-items:center;gap:20px;overflow:auto;white-space:nowrap;color:#bbb;font-size:12px;margin-bottom:10px}
  .overview b,h2{color:white}
  h2{font-size:13px;font-weight:bold;margin:0;text-transform:uppercase;letter-spacing:.06em}
  .tag{padding:0 6px;background:var(--tone);color:var(--tone-ink);font-weight:bold;font-size:11px;white-space:nowrap}
  .commerce caption{text-align:left;color:#bbb;padding:5px 0 9px}
  .commerce tfoot th:not(:first-child){text-align:right}
  .details{margin-bottom:10px;overflow:auto}
  .results{min-width:0}
  table{white-space:nowrap;width:100%;border-collapse:collapse;margin:0 0 24px;font-size:12px;font-variant-numeric:tabular-nums}
  th{background:var(--header);font-weight:bold}
  th,td{padding:6px 6px;text-align:right;border:0}
  tbody tr:nth-child(even){background:var(--band)}
  th:first-child,td:first-child,th:nth-child(2),td:nth-child(2){text-align:left}
  /* The leaderboard stays at the top while the live games and results scroll below it. */
  .board{position:sticky;top:0;z-index:2;background:#000;padding-top:8px}
  .board table{margin-bottom:16px}
  .board th{position:static}
  .summary tbody tr{background:#000}
  .summary tbody tr:nth-child(even){background:var(--band)}
  .slot{display:inline-block;width:3ch;height:10px;vertical-align:middle;background:linear-gradient(90deg,var(--header) 0 40%,#6b6b6b 50%,var(--header) 60% 100%) 0 0/300% 100%;animation:wait 1.4s linear infinite}
  @keyframes wait{to{background-position:-150% 0}}
  .summary th:nth-child(3),.summary td:nth-child(3){text-align:left}
  .games .group{border-left:1px solid var(--header)}
  .games th.group{border-color:var(--band);text-align:center}
  .games .metrics th{background:#343434;text-align:right}
  .games td:nth-child(4){white-space:nowrap}
  .stall{color:#fca5a5}
  .seat{display:grid;gap:2px}
  .note{margin:0 0 8px;color:#a1a1a1;font-size:12px}
  .hero{grid-template-columns:auto 1fr;align-items:center;gap:8px}
  .hero-name{color:#a1a1a1;font-size:11px}
  .live{display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:12px;margin:0 0 24px}
  .game{background:var(--band);padding:8px 10px}
  h3{margin:0 0 6px;font-size:12px;font-weight:bold;color:#a1a1a1}
  .muted{color:#a1a1a1}
  .row{display:grid;grid-template-columns:minmax(160px,310px) 36px 1fr;gap:8px;align-items:center;height:22px;font-size:12px;font-variant-numeric:tabular-nums}
  .row .tag{justify-self:start}
  .fame{text-align:right;font-weight:bold}
  .who{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .track{height:8px;background:#000}
  .bar{display:block;height:100%;background:var(--tone);transition:width .4s}
  .tabs{display:flex;white-space:nowrap}
  .tabs button{height:26px;padding:0 12px;background:#000;color:#fff;font-size:12px}
  .tabs button+button{border-left:0}
  .tabs button.on{background:#fff;color:#000}
  .toggle{justify-self:start;height:26px;padding:0 10px;background:#000;color:#fff;font-size:12px}
  .toggle.on{background:#fff;color:#000}
  .gallery{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(350px,100%),1fr));gap:12px}
  .card{display:grid;gap:4px;height:auto;padding:10px 12px;text-align:left;background:var(--band);color:#fff;border:1px solid var(--band);white-space:normal}
  .card:hover{border-color:#a1a1a1}
  .card.current{border-color:#fff}
  .card-head{display:flex;justify-content:space-between;gap:8px}
  .card-sub{color:#a1a1a1;font-size:12px;margin-bottom:4px}
  .card-row{white-space:nowrap;display:grid;grid-template-columns:1fr auto auto;gap:8px;align-items:center;font-size:12px;font-variant-numeric:tabular-nums}
  @media(max-width:1500px){th,td{padding-inline:4px}}
  @media(max-width:1360px){.summary th,.summary td{padding-inline:2px}table{font-size:11px}th,td{padding-inline:3px}}
  @media(max-width:1150px){
    .lab{padding-inline:16px}
    .body{grid-template-columns:minmax(240px,1fr) minmax(0,3fr);gap:16px}
  }
  @media(max-width:900px){.body{grid-template-columns:minmax(0,1fr)}.settings{position:static;max-height:none}}
  @media(max-width:600px){
    .lab{padding:12px}
    header{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
    th,td{padding-inline:3px}
    .live{grid-template-columns:minmax(0,1fr)}
  }
</style>
