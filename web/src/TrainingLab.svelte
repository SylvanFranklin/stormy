<script>
  // The Training tab reads PPO updates and Captain generations. Only PPO runs start here.
  import { onDestroy } from 'svelte';
  import { heroes } from './heroes.ts';
  let runs = $state([]), run = $state(new URLSearchParams(location.search).get('run') || ''), rows = $state([]), error = $state(''), now = $state(Date.now()), active = $state(null);
  // A new run's settings. Minutes 0: no limit (stop it with the button).
  let draft = $state({name: '', minutes: 0, workers: 14, botFraction: 25}), busy = $state(false), notice = $state('');
  // Accents from the game palette (colors.css): gold for the trained bot, sea blue for the built-in bots, each hero its own color.
  const TRAINED = 'var(--ui-accent)', BUILT_IN = 'var(--phase-oracle)';
  const heroKey = (name) => heroes.find(hero => hero.name === name)?.key;
  let timer, loading = false;
  const isCaptain = name => name.startsWith('captain/');
  const runLabel = name => isCaptain(name) ? 'Evolutionary · ' + name.slice('captain/'.length) : 'PPO · ' + name;
  const captain = $derived(isCaptain(run));

  // Each chart has one y axis. Win rates are fractions in the log and show as percent.
  // The main chart: the evaluation (rl/eval.ts, fixed deals, the trained bot in every seat in turn) with its 95% interval.
  const main = {id: 'eval', title: 'Evaluation: win rate against built-in bots', note: 'Every few updates the trainer plays the same fixed games: one trained seat (rotating) against three built-in bots. Capped games count as losses. The band is the 95% interval; the dotted line is an even share.',
    series: [{key: 'eval_win', label: 'Trained bot', scale: 100, color: TRAINED, band: ['eval_win_lo', 'eval_win_hi']}, {key: 'eval_complete_win', label: 'Complete games only', scale: 100, second: true, color: TRAINED}],
    unit: '%', min: 0, max: 100, reference: {value: 25, label: 'Even (1 of 4)'}, dots: true, wide: true};
  const charts = [
    {id: 'win', title: 'Win rate in training games against bots', note: 'Moving mean over the last training games with built-in bots (the policy samples). Capped games count as losses; dashed: complete games only.',
      series: [{key: 'bot_win', label: 'All games', scale: 100, color: TRAINED}, {key: 'bot_win_complete', label: 'Complete games only', scale: 100, second: true, color: TRAINED}], unit: '%', min: 0, max: 100, reference: {value: 25, label: 'Even (1 of 4)'}},
    {id: 'truncated', title: 'Capped games', note: 'Share of games cut off at the decision cap (truncated) or stalled. Above 2% the trainer prints an alarm: the policy may freeze games.',
      series: [{key: 'truncated_share', label: 'Truncated', scale: 100, color: '#fca5a5'}, {key: 'stalled_share', label: 'Stalled', scale: 100, second: true, color: '#a1a1a1'}], unit: '%', min: 0, reference: {value: 2, label: 'Alarm (2%)'}},
    {id: 'length', title: 'Decisions per game', note: 'Agent decisions per finished game (all seats). It doubles when the policy drags games out.',
      series: [{key: 'game_decisions', label: 'Decisions per game', color: '#fff'}], min: 0},
    {id: 'fame', title: 'Final fame against built-in bots', note: 'Mean final fame per seat in the training games with bots.',
      series: [{key: 'bot_agent_fame', label: 'Trained bot', color: TRAINED}, {key: 'bot_bot_fame', label: 'Built-in bots', second: true, color: BUILT_IN}], min: 0},
    {id: 'pool', title: 'Score against past versions', note: 'The current bot against earlier snapshots of itself: 50% is even (mean place, not only wins).', series: [{key: 'pool_win', label: 'Against snapshots', scale: 100, color: TRAINED}], unit: '%', min: 0, max: 100, reference: {value: 50, label: 'Even'}},
    {id: 'dps', title: 'Training speed', note: 'Decisions trained per second over the whole run.', series: [{key: 'dps', label: 'Decisions/s', color: '#fff'}], min: 0},
    {id: 'busy', title: 'Worker use', note: 'Share of time the actor workers play (they also play while the trainer updates).', series: [{key: 'worker_busy', label: 'Workers busy', scale: 100, color: '#fff'}], unit: '%', min: 0, max: 100},
    {id: 'update', title: 'Trainer time per update', note: 'Seconds of the PPO update and of the wait for the next rollout. A rising update time means a leak.', series: [{key: 'update_s', label: 'Update', color: '#fff'}, {key: 'wait_s', label: 'Wait for rollout', second: true, color: '#a1a1a1'}], min: 0},
    {id: 'entropy', title: 'Policy entropy', note: 'How much the bot still explores. It falls as the bot becomes sure of its moves.', series: [{key: 'entropy', label: 'Entropy', color: '#fff'}], min: 0},
    {id: 'ev', title: 'Explained variance', note: 'How well the value head predicts the returns (1 is perfect, 0 no better than the mean).', series: [{key: 'explained_var', label: 'Explained variance', color: '#fff'}], max: 1},
  ];
  const M = {l: 46, r: 14, t: 10, b: 22};
  const size = (chart) => chart.wide ? {W: 1400, H: 300} : {W: 520, H: 200};

  async function poll() {
    if (loading) return;
    loading = true;
    const requested = run;
    try {
      const query = run ? `?name=${encodeURIComponent(run)}&from=${rows.length}` : '';
      const response = await fetch('/api/dev/training' + query);
      if (response.status === 404) throw Error('The room server has no Training tab: it was started without STORMY_DEV_TOOLS=1. Stop the dev server and start it again (scripts/dev.js sets it).');
      if (!response.ok) throw Error(`The room server refused (HTTP ${response.status}).`);
      const data = await response.json();
      // Never append late rows from a previous selection to a different run.
      if (requested !== run) { loading = false; return poll(); }
      runs = data.runs; now = data.now; active = data.active; error = '';
      // A run started here opens at once.
      // A run from the address stays; otherwise the active run, else the newest.
      const want = runs.some(item => item.name === run) ? null : active?.name ?? runs[0]?.name ?? null;
      if (want && want !== run) { run = want; rows = []; loading = false; return poll(); }
      if (data.rows.length) rows = [...rows, ...data.rows];
    } catch (cause) { error = cause.message.includes('fetch') ? `The room server did not answer (${cause.message}).` : cause.message; }
    loading = false;
  }
  function pick(name) { run = name; rows = []; poll(); }
  // The chosen run stays in the address (?lab=training&run=NAME).
  $effect(() => { const params = new URLSearchParams(location.search); if (run) params.set('run', run); else params.delete('run'); history.replaceState(null, '', '?' + params); });
  /** Start, continue (resume from the run's checkpoint) or stop a training run on the room server. */
  async function control(body) {
    busy = true; error = '';
    try {
      const response = await fetch('/api/dev/training', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || `The room server refused (HTTP ${response.status}).`);
      if (body.action === 'start') { draft.name = ''; pick(body.name); }
      else if (body.action === 'export') { notice = `Exported rl/checkpoints/${data.exported}.json: pick "Trained network: ${data.exported}" for a bot (reload the page to see it in the list).`; poll(); }
      else poll();
    } catch (cause) { error = cause.message; }
    busy = false;
  }
  const start = () => control({action: 'start', name: draft.name.trim(), minutes: draft.minutes, workers: draft.workers, botFraction: draft.botFraction / 100});
  const resume = () => control({action: 'start', name: run, minutes: draft.minutes, workers: draft.workers, botFraction: draft.botFraction / 100, resume: true});
  const stop = () => control({action: 'stop'});
  const selected = $derived(runs.find(item => item.name === run));
  const since = (ms) => clock(Math.max(0, (now - ms) / 1000));
  poll();
  timer = setInterval(poll, 3000);
  onDestroy(() => clearInterval(timer));

  const last = $derived(rows.at(-1) || {});
  const modified = $derived(runs.find(item => item.name === run)?.modified || 0);
  const ago = $derived(modified ? Math.max(0, Math.round((now - modified) / 1000)) : null);
  const live = $derived(ago !== null && ago < 90);

  /** [time, value] for each update that has the value. */
  function points(series) {
    const out = [];
    for (const row of rows) {
      const raw = series.get ? series.get(row) : row[series.key];
      if (raw == null) continue;
      const value = raw * (series.scale || 1);
      const band = series.band?.map(key => row[key] == null ? null : row[key] * (series.scale || 1));
      out.push(band && band[0] != null && band[1] != null ? [row.time, value, band[0], band[1]] : [row.time, value]);
    }
    return out;
  }
  const latest = (key, scale = 1) => points({key, scale}).at(-1)?.[1] ?? null;
  const first = $derived(rows.find(row => row.bot_win != null));
  const lastEval = $derived(rows.findLast(row => row.eval_win != null));
  const alarm = $derived(last.alarm || null);
  const percent = (v) => v == null ? '–' : number(v * 100, '%');
  const total = (data, key) => data.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  const recorded = $derived(captain ? rows.filter(row => row.seats > 0 && row.exits != null) : []);
  const choices = $derived(recorded.filter(row => row.exitChoices != null));
  const learners = $derived(captain && rows.some(row => row.learnerSeats));
  const choiceHint = 'Share of ships that chose a route to an exit at least once.';
  const exitHint = 'Share of ships that left the map before the game ended.';

  function ticks(lo, hi, count = 4) {
    const span = hi - lo || 1, rough = span / count, size = Math.pow(10, Math.floor(Math.log10(rough)));
    const step = [1, 2, 2.5, 5, 10].map(f => f * size).find(s => span / s <= count) || 10 * size, out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }
  function timeTicks(end) {
    const step = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400].find(s => end / s <= 6) || 172800, out = [];
    for (let t = 0; t <= end; t += step) out.push(t);
    return out;
  }
  const clock = (s) => s == null ? '–' : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.round(s % 3600 / 60)).padStart(2, '0')}`;
  const axisTime = (s) => s < 3600 ? `${Math.round(s / 60)}m` : s % 3600 ? `${Math.floor(s / 3600)}h${String(Math.round(s % 3600 / 60)).padStart(2, '0')}` : `${s / 3600}h`;
  const number = (v, unit = '', digits = 1) => v == null || Number.isNaN(v) ? '–' : (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString() : v.toFixed(digits)) + unit;

  /** Everything one chart draws, from the rows. */
  function layout(chart) {
    const series = chart.series.map(s => ({...s, points: points(s)}));
    const all = series.flatMap(s => s.points.flatMap(p => p.length > 2 ? [p, [p[0], p[2]], [p[0], p[3]]] : [p]));
    if (!all.length) return {empty: true};
    const {W, H} = size(chart);
    const end = Math.max(60, rows.at(-1).time), values = all.map(p => p[1]).concat(chart.reference ? [chart.reference.value] : []);
    let lo = chart.min ?? Math.min(...values), hi = chart.max ?? Math.max(...values);
    if (chart.max == null) hi = hi + (hi - lo) * 0.08 || 1;
    const yTicks = ticks(lo, hi);
    if (chart.max == null) hi = Math.max(hi, yTicks.at(-1));
    const x = t => M.l + t / end * (W - M.l - M.r), y = v => H - M.b - (v - lo) / (hi - lo || 1) * (H - M.t - M.b);
    const line = (pts, index) => pts.map(p => `${x(p[0]).toFixed(1)},${y(Math.min(hi, Math.max(lo, p[index]))).toFixed(1)}`).join(' ');
    const bandPath = (pts) => { const b = pts.filter(p => p.length > 2); return b.length ? [...b.map(p => `${x(p[0]).toFixed(1)},${y(Math.min(hi, Math.max(lo, p[3]))).toFixed(1)}`), ...b.reverse().map(p => `${x(p[0]).toFixed(1)},${y(Math.min(hi, Math.max(lo, p[2]))).toFixed(1)}`)].join(' ') : ''; };
    return {W, H, end, x, y, yTicks, xTicks: timeTicks(end), lines: series.map(s => ({...s, shown: line(s.points, 1), band: s.band ? bandPath(s.points) : '', last: s.points.at(-1)}))};
  }
  // By hero: the heroes the last update reports, each with its self-play and against-bots win rates over time.
  const heroNames = $derived(Object.keys(last.heroes || {}));
  const heroCharts = $derived(heroNames.map(name => ({id: 'hero-' + name, title: name, unit: '%', min: 0, max: 100, reference: {value: 25, label: 'Even (1 of 4)'},
    tone: heroKey(name) ? `var(--${heroKey(name)}-light)` : '#fff',
    series: [{key: 'self_win', label: 'Self-play', scale: 100, color: heroKey(name) ? `var(--${heroKey(name)}-light)` : '#fff', get: row => row.heroes?.[name]?.self_win},
      {key: 'bot_win', label: 'Against bots', scale: 100, second: true, color: heroKey(name) ? `var(--${heroKey(name)}-dark)` : '#a1a1a1', get: row => row.heroes?.[name]?.bot_win}]})));
  const layouts = $derived(Object.fromEntries([main, ...charts, ...heroCharts].map(chart => [chart.id, layout(chart)])));

  // Hover: the chart id and the time under the pointer.
  let hover = $state(null);
  function move(event, chart) {
    const box = event.currentTarget.getBoundingClientRect(), view = layouts[chart.id];
    const px = (event.clientX - box.left) * view.W / box.width;
    hover = {id: chart.id, t: Math.max(0, Math.min(view.end, (px - M.l) / (view.W - M.l - M.r) * view.end)), left: event.clientX - box.left};
  }
  // Play style of the run's best weights (training-log.ts trainingStyle: rl/behavior.ts against built-in bots).
  let style = $state(null);
  async function pollStyle() {
    if (!run || captain) return;
    const requested = run;
    try {
      const response = await fetch(`/api/dev/training?style=1&name=${encodeURIComponent(run)}`);
      const data = response.ok && await response.json();
      if (data && requested === run) style = data;
    } catch { /* the main poll shows server errors */ }
  }
  let styleRun = '';
  $effect(() => { if (run !== styleRun) { styleRun = run; style = null; pollStyle(); } });
  const styleTimer = setInterval(pollStyle, 30000);
  onDestroy(() => clearInterval(styleTimer));
  // Bright tones that read on the black page, one per fame source.
  const SOURCES = [
    {key: 'helen', label: 'Helen', color: '#f472b6'},
    {key: 'shipGifts', label: 'Gifts aboard', color: '#ef4444'},
    {key: 'allyGifts', label: 'Gifts at allied palaces', color: '#f59e0b'},
    {key: 'alliances', label: 'Alliance tokens', color: '#4ade80'},
    {key: 'sacks', label: 'Sacked palaces', color: '#fb923c'},
    {key: 'experts', label: 'Experts', color: '#a78bfa'},
    {key: 'phantoms', label: 'Redeemed phantoms', color: '#67e8f9'},
    {key: 'trial', label: 'Trial combat', color: '#facc15'},
    {key: 'exit', label: 'Left the board (doubled)', color: '#94a3b8'},
  ];
  /** Stacked bar parts: positive sources as shares of their sum; negative ones listed apart. */
  function bar(sources) {
    if (!sources) return null;
    const parts = SOURCES.map(s => ({...s, value: sources[s.key] || 0}));
    const total = parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) || 1;
    return {total: parts.reduce((sum, p) => sum + p.value, 0), parts: parts.filter(p => p.value > 0).map(p => ({...p, share: p.value / total})), negative: parts.filter(p => p.value < 0)};
  }
  const profile = $derived(style?.profile);
  const styleRows = $derived(profile ? [
    {label: 'Trained bot, all games', tone: TRAINED, data: profile.agent?.fameSources},
    {label: 'Trained bot, games it won', tone: TRAINED, data: profile.agent?.winnerFameSources},
    {label: 'Built-in bots', tone: BUILT_IN, data: profile.bot?.fameSources},
  ].map(row => ({...row, bar: bar(row.data)})).filter(row => row.bar) : []);
  const nearest = (pts, t) => pts.reduce((best, p) => Math.abs(p[0] - t) < Math.abs(best[0] - t) ? p : best, pts[0]);
</script>

{#snippet plot(chart)}
  {@const view = layouts[chart.id]}
  <div class="chart">
    <h3>{#if chart.tone}<span class="hero-tag" style:--tone={chart.tone}>{chart.title}</span>{:else}{chart.title}{/if}</h3>
    {#if chart.note}<p class="muted">{chart.note}</p>{/if}
    {#if chart.series.length > 1 || chart.reference}
      <div class="legend">{#each chart.series as s (s.key)}<span><i class:second={s.second} style:--tone={s.color}></i>{s.label}</span>{/each}{#if chart.reference}<span><i class="reference"></i>{chart.reference.label}</span>{/if}</div>
    {/if}
    {#if view.empty}<p class="nodata">No data yet</p>
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div class="plot" onmousemove={(event) => move(event, chart)} onmouseleave={() => hover = null}>
        <svg viewBox="0 0 {view.W} {view.H}" role="img" aria-label={chart.title}>
          {#each view.yTicks as v (v)}<line x1={M.l} x2={view.W - M.r} y1={view.y(v)} y2={view.y(v)} class="grid"/><text x={M.l - 6} y={view.y(v) + 4} text-anchor="end">{number(v, chart.unit, Number.isInteger(v) ? 0 : 1)}</text>{/each}
          <line x1={M.l} x2={view.W - M.r} y1={view.H - M.b} y2={view.H - M.b} class="axis"/>
          {#each view.xTicks as t (t)}<text x={view.x(t)} y={view.H - 6} text-anchor="middle">{axisTime(t)}</text>{/each}
          {#if chart.reference}<line x1={M.l} x2={view.W - M.r} y1={view.y(chart.reference.value)} y2={view.y(chart.reference.value)} class="reference"/>{/if}
          {#each view.lines as s (s.key)}
            {#if s.band}<polygon points={s.band} class="band" style:--tone={s.color}/>{/if}
            <polyline points={s.shown} class="line" class:second={s.second} style:--tone={s.color}/>
            {#if chart.dots && !s.second}{#each s.points as p (p[0])}{#if p.length > 2}<line x1={view.x(p[0])} x2={view.x(p[0])} y1={view.y(p[2])} y2={view.y(p[3])} class="whisker" style:--tone={s.color}/>{/if}<circle cx={view.x(p[0])} cy={view.y(p[1])} r="2.5" class="dot-mark" style:--tone={s.color}/>{/each}{/if}
            {#if s.last}<rect x={view.x(s.last[0]) - 4} y={view.y(s.last[1]) - 4} width="8" height="8" class="mark" style:--tone={s.color}/>{/if}
          {/each}
          {#if hover?.id === chart.id}
            {@const at = view.lines.filter(s => s.points.length).map(s => ({...s, p: nearest(s.points, hover.t)}))}
            {#if at.length}
              <line x1={view.x(at[0].p[0])} x2={view.x(at[0].p[0])} y1={M.t} y2={view.H - M.b} class="cross"/>
              {#each at as s (s.key)}<rect x={view.x(s.p[0]) - 4} y={view.y(s.p[1]) - 4} width="8" height="8" class="mark" style:--tone={s.color}/>{/each}
            {/if}
          {/if}
        </svg>
        {#if hover?.id === chart.id}
          {@const at = view.lines.filter(s => s.points.length).map(s => ({...s, p: nearest(s.points, hover.t)}))}
          {#if at.length}
            <div class="tip" style:left="{Math.min(hover.left + 14, view.W > 600 ? 1200 : 300)}px">
              <div class="muted">{clock(at[0].p[0])} of training</div>
              {#each at as s (s.key)}<div><i class:second={s.second} style:--tone={s.color}></i>{s.label}: <b>{number(s.p[1], chart.unit)}</b>{#if s.p.length > 2}&nbsp;({number(s.p[2], chart.unit)} to {number(s.p[3], chart.unit)}){/if}</div>{/each}
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

<div class="training">
  <div class="controls">
    {#if active}
      <span class="running"><span class="dot"></span>Training <b>{active.name}</b> · started {since(active.started)} ago{active.minutes ? ` · stops after ${active.minutes} min` : ''}{active.stopping ? ' · stopping: saving the weights' : ''}</span>
      <button class="resume" onclick={() => control({action: 'export', name: active.name})} disabled={busy || active.stopping} title="Writes rl/checkpoints/{active.name}.json from the last save, for a bot to use now">Export weights now</button>
      <button class="stop" onclick={stop} disabled={busy || active.stopping}>{active.stopping ? 'Stopping…' : 'Stop and save'}</button>
    {:else}
      <label>New PPO run<input placeholder="name" bind:value={draft.name} maxlength="40"></label>
      <label>Minutes (0 = no limit)<input type="number" min="0" bind:value={draft.minutes}></label>
      <label>Workers<input type="number" min="1" max="17" bind:value={draft.workers}></label>
      <label>Games vs bots %<input type="number" min="0" max="100" bind:value={draft.botFraction}></label>
      <button class="start" onclick={start} disabled={busy || !draft.name.trim()}>Start training</button>
      {#if selected?.checkpoint}<button class="resume" onclick={resume} disabled={busy}>Continue {run}</button>{/if}
    {/if}
  </div>
  <div class="params">
    <label>Run<select value={run} onchange={(event) => pick(event.currentTarget.value)}>{#each runs as item (item.name)}<option value={item.name}>{runLabel(item.name)}</option>{/each}</select></label>
    <span class="status" class:live>{#if error}{:else if !runs.length}No runs in web/rl/runs yet{:else if live}<span class="dot"></span>Live · updated {ago} s ago{#if selected?.weights} · weights saved{/if}{:else if ago !== null}<span class="dot"></span>Not training · last update {clock(ago)} ago{#if selected?.weights} · weights in rl/checkpoints/{run}.json{/if}{/if}</span>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  {#if notice}<p class="notice">{notice}</p>{/if}
  {#if !runs.length}
    {#if !error}<p class="empty">Start a run: cd web &amp;&amp; rl/.venv/bin/python rl/train.py --name NAME --minutes 600 (see web/rl/README.md).</p>{/if}
  {:else if captain}
    {@const seats = total(recorded, 'seats')}
    {@const exited = total(recorded, 'exits')}
    {@const chose = total(choices, 'exitChoices')}
    {@const tracked = total(choices, 'seats')}
    {@const hill = last.group != null}
    <div class="tiles">
      <div class="tile"><span class="label">Completed games</span><b>{(hill ? last.played : total(rows, 'complete')).toLocaleString()}</b><span class="muted">{rows.length} {hill ? 'rounds' : 'generations'}</span></div>
      <div class="tile"><span class="label">Ships</span><b>{seats ? seats.toLocaleString() : '–'}</b><span class="muted">all seats in completed games</span></div>
      <div class="tile" title={choiceHint}><span class="label">Chose exit</span><b class="trained">{percent(tracked ? chose / tracked : null)}</b><span class="muted">{tracked ? `${chose.toLocaleString()} of ${tracked.toLocaleString()} ships` : 'No choices recorded'}</span></div>
      <div class="tile" title={exitHint}><span class="label">Left map</span><b class="trained">{percent(seats ? exited / seats : null)}</b><span class="muted">{seats ? `${exited.toLocaleString()} of ${seats.toLocaleString()} ships` : 'No outcomes recorded'}</span></div>
    </div>
    <h2>{runLabel(run)} · {hill ? 'Hill climbing' : 'Training history'}</h2>
    <p class="muted">Each ship counts once per completed game. A storm can interrupt a chosen exit. A dash means the log has no data for that column.</p>
    <div class="table-scroll">
      <table class="captain-runs">
        <thead><tr><th>{hill ? 'Round' : 'Generation'}</th><th>Games</th><th>Ships</th><th title={choiceHint}>Chose exit</th><th title={exitHint}>Left map</th><th>Exits</th><th>Stayed</th>
          {#if learners}<th>Learners chose exit</th><th>Learners left map</th>{/if}
          <th>Hospitality</th><th>Diplomacy</th><th>Sack</th><th>Challenges</th></tr></thead>
        <tbody>{#each rows.slice().reverse() as row (row.gen)}<tr>
          <td>{row.gen}</td><td>{row.complete ?? row.played - (rows[row.gen - 2]?.played ?? 0)}</td><td>{row.seats ?? '–'}</td>
          <td>{percent(row.exitChoiceRate)}</td><td>{percent(row.exitRate)}</td><td>{row.exits ?? '–'}</td><td>{row.stayed ?? '–'}</td>
          {#if learners}<td>{percent(row.learnerExitChoiceRate)}</td><td>{percent(row.learnerExitRate)}</td>{/if}
          <td>{row.hospitality}</td><td>{row.diplomacy}</td><td>{row.sack}</td><td>{row.challenges}</td>
        </tr>{/each}</tbody>
      </table>
    </div>
  {:else}
    <div class="tiles">
      <div class="tile"><span class="label">Eval win rate</span><b class="trained">{percent(lastEval?.eval_win)}</b><span class="muted">{lastEval ? `95% ${percent(lastEval.eval_win_lo)} to ${percent(lastEval.eval_win_hi)} · update ${lastEval.eval_update}` : 'no evaluation yet'} · even 25%</span></div>
      <div class="tile"><span class="label">Win vs bots (training)</span><b class="trained">{number(latest('bot_win', 100), '%')}</b><span class="muted">complete games {number(latest('bot_win_complete', 100), '%')}{first ? ` · started at ${number(first.bot_win * 100, '%')}` : ''}</span></div>
      <div class="tile"><span class="label">Capped games</span><b class:alarm={(last.truncated_share ?? 0) > 0.02}>{percent(last.truncated_share)}</b><span class="muted">stalled {percent(last.stalled_share)} · alarm above 2%</span></div>
      <div class="tile"><span class="label">Decisions per game</span><b>{number(last.game_decisions, '', 0)}</b><span class="muted">fame vs bots <span class="trained">{number(latest('bot_agent_fame'), '', 0)}</span> / <span class="built-in">{number(latest('bot_bot_fame'), '', 0)}</span></span></div>
      <div class="tile"><span class="label">Games</span><b>{(last.games ?? 0).toLocaleString()}</b><span class="muted">{(last.decisions ?? 0).toLocaleString()} decisions</span></div>
      <div class="tile"><span class="label">Left map</span><b class="trained">{percent(last.exit_rate)}</b><span class="muted">{last.exit_seats == null ? 'Exit data unavailable' : `Chose exit ${percent(last.exit_choice_rate)} · ${last.exit_seats} trained seats`}</span></div>
      <div class="tile"><span class="label">Training time</span><b>{clock(last.time)}</b><span class="muted">update {last.update ?? 0}</span></div>
      <div class="tile"><span class="label">Speed</span><b>{number(last.dps, '', 0)}</b><span class="muted">decisions/s · workers busy {percent(last.worker_busy)} · update {number(last.update_s, ' s')}</span></div>
    </div>
    {#if alarm}<p class="error" role="alert">Alarm at update {last.update}: {alarm}. The policy may be freezing games: see web/rl/README.md, "The alarm".</p>{/if}
    <div class="main-chart">{@render plot(main)}</div>
    <h2>How the best weights play</h2>
    {#if profile}
      {@const a = profile.agent}
      {@const b = profile.bot}
      {@const t = a.trialPerGame || {}}
      {@const bt = b?.trialPerGame || {}}
      <p class="muted">{style.games} games against built-in bots (difficulty 5), the trained bot in each seat in turn · weights {style.weights} · played {since(style.generated)} ago{style.refreshing ? ' · playing newer weights now' : ''}</p>
      <div class="tiles">
        <div class="tile"><span class="label">Win rate</span><b class="trained">{percent(a.winRate)}</b><span class="muted">built-in bots {percent(b?.winRate)} · even 25%</span></div>
        <div class="tile"><span class="label">Final fame</span><b class="trained">{number(a.fame, '', 0)}</b><span class="muted">built-in bots <span class="built-in">{number(b?.fame, '', 0)}</span></span></div>
        <div class="tile"><span class="label">Helen share of fame</span><b style:color="#f472b6">{percent(a.fame ? a.helenFame / a.fame : null)}</b><span class="muted">built-in bots {percent(b?.fame ? b.helenFame / b.fame : null)}</span></div>
        <div class="tile"><span class="label">Real Helen known</span><b style:color="#f472b6">{a.helen?.knownTurn == null ? '–' : 'turn ' + number(a.helen.knownTurn, '', 1)}</b><span class="muted">in {percent(a.helen?.knownShare)} of games · carried by turn {number(a.helen?.aboardTurn, '', 1)} ({percent(a.helen?.aboardShare)}) · holds it at the end {percent(a.helen?.atEndShare)} · built-in bots: known turn {number(b?.helen?.knownTurn, '', 1)}, at the end {percent(b?.helen?.atEndShare)}</span></div>
        <div class="tile"><span class="label">Alliances per game</span><b style:color="#4ade80">{number(a.alliances, '', 2)}</b><span class="muted">built-in bots {number(b?.alliances, '', 2)}</span></div>
        <div class="tile"><span class="label">Sacks per game</span><b style:color="#fb923c">{number(a.sacked, '', 2)}</b><span class="muted">built-in bots {number(b?.sacked, '', 2)}</span></div>
        <div class="tile"><span class="label">Trial combat per game</span><b style:color="#facc15">{number(t.combats, '', 2)}</b><span class="muted">meetings {number(t.meetings, '', 2)} · challenges {number(t.challenges, '', 2)} · won {number(t.wins, '', 2)} · lost {number(t.losses, '', 2)}</span></div>
        <div class="tile"><span class="label">Challenges declined</span><b style:color="#facc15">{number(bt.declined, '', 2)}</b><span class="muted">by built-in bots per game · trained bot {number(t.declined, '', 2)} · a decline transfers one available token</span></div>
      </div>
      <div class="chart sources">
        <h3>Where the fame comes from</h3>
        <p class="muted">Mean final fame per seat, by source, as shares of the bar. Hover over a part for its fame.</p>
        {#each styleRows as row (row.label)}
          <div class="source-row">
            <span class="source-label" style:color={row.tone}>{row.label} · {number(row.bar.total, '', 0)}</span>
            <div class="source-bar">{#each row.bar.parts as part (part.key)}<span style:background={part.color} style:width="{part.share * 100}%" title="{part.label}: {number(part.value, '', 1)} fame ({percent(part.share)})"></span>{/each}</div>
            {#if row.bar.negative.length}<span class="muted">{#each row.bar.negative as part (part.key)}{part.label} {number(part.value, '', 0)} {/each}</span>{/if}
          </div>
        {/each}
        <div class="legend">{#each SOURCES as s (s.key)}<span><b class="swatch" style:background={s.color}></b>{s.label}</span>{/each}</div>
      </div>
    {:else}
      <p class="muted">{style?.refreshing ? 'Playing games with the best weights (about a minute)…' : 'No weights yet: the play style appears after the first evaluation.'}</p>
    {/if}
    <div class="charts">
      {#each charts as chart (chart.id)}{@render plot(chart)}{/each}
    </div>
    {#if heroNames.length}
      <h2>By hero</h2>
      <p class="muted">Win rate: the hero's share of the wins (even is 25%). Self-play: every seat is the trained bot. Against bots: the trained bot plays this hero against three built-in bots (capped games are losses). Eval: the last evaluation. Means over the last games of each kind.</p>
      <div class="table-scroll">
      <table>
        <thead><tr><th>Hero</th><th>Self-play games</th><th>Self-play fame</th><th>Self-play win</th><th>Games vs bots</th><th>Fame vs bots</th><th>Win vs bots</th><th>Eval games</th><th>Eval fame</th><th>Eval win</th></tr></thead>
        <tbody>{#each heroNames as name (name)}{@const h = last.heroes[name]}{@const e = lastEval?.heroes?.[name]}<tr>
          <td><span class="hero-tag" style:--tone={heroKey(name) ? `var(--${heroKey(name)}-light)` : '#a1a1a1'}>{name}</span></td><td>{h.self_games}</td><td>{number(h.self_fame)}</td><td>{h.self_win == null ? '–' : number(h.self_win * 100, '%')}</td>
          <td>{h.bot_games}</td><td>{number(h.bot_fame)}</td><td>{h.bot_win == null ? '–' : number(h.bot_win * 100, '%')}</td>
          <td>{e?.eval_games ?? '–'}</td><td>{number(e?.eval_fame)}</td><td>{percent(e?.eval_win)}</td>
        </tr>{/each}</tbody>
      </table>
      </div>
      <div class="charts">{#each heroCharts as chart (chart.id)}{@render plot(chart)}{/each}</div>
    {/if}
    <h2>Last updates</h2>
    <p class="muted">Exit rates cover the current model's seats in completed games during each update. A dash means the update has no recorded results for that column.</p>
    <div class="table-scroll">
    <table>
      <thead><tr><th>Update</th><th>Time</th><th>Games</th><th title={choiceHint}>Chose exit</th><th title={exitHint}>Left map</th><th>Eval win</th><th>Win vs bots</th><th>Complete only</th><th>Capped</th><th>Dec./game</th><th>Vs past</th><th>Decisions/s</th><th>Update s</th><th>Entropy</th></tr></thead>
      <tbody>{#each rows.slice(-12).reverse() as row (row.update)}<tr>
        <td>{row.update}</td><td>{clock(row.time)}</td><td>{row.games}</td><td>{percent(row.exit_choice_rate)}</td><td>{percent(row.exit_rate)}</td>
        <td>{percent(row.eval_win)}</td><td>{percent(row.bot_win)}</td><td>{percent(row.bot_win_complete)}</td><td>{percent(row.truncated_share)}</td><td>{number(row.game_decisions, '', 0)}</td>
        <td>{percent(row.pool_win)}</td><td>{number(row.dps, '', 0)}</td><td>{number(row.update_s, '', 2)}</td><td>{number(row.entropy, '', 2)}</td>
      </tr>{/each}</tbody>
    </table>
    </div>
  {/if}
</div>

<style>
  /* Same look as the Bot lab: black page, white monospace text, square edges, striped rows. No color: the second series is gray and dashed. */
  .training{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
  .table-scroll{overflow-x:auto}
  .params{display:grid;grid-template-columns:minmax(200px,320px) 1fr;gap:10px;align-items:end}
  label{display:grid;gap:4px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#a1a1a1}
  select{box-sizing:border-box;height:32px;padding:0 8px;border:1px solid #414141;border-radius:0;background:#000;color:#fff;font-size:13px}
  /* Same height as the select, so the status lines up with it. */
  .controls{display:grid;grid-template-columns:minmax(160px,240px) repeat(3,minmax(110px,170px)) auto auto 1fr;gap:10px;align-items:end;padding:12px;background:#232323}
  .controls:has(.running){grid-template-columns:1fr auto auto}
  input{box-sizing:border-box;height:32px;padding:0 8px;border:1px solid #414141;border-radius:0;background:#000;color:#fff;font-size:13px;min-width:0}
  .controls button{height:32px;padding:0 14px;border-radius:0;font-size:13px;cursor:pointer;white-space:nowrap}
  .start{background:var(--ui-accent);color:#000;border:1px solid var(--ui-accent)}
  .start:disabled{background:#414141;border-color:#414141;color:#a1a1a1;cursor:default}
  .resume,.stop{background:#000;color:#fff;border:1px solid #fff}
  .running{display:flex;align-items:center;gap:8px;height:32px;font-size:13px}
  .running .dot{background:var(--ui-accent);animation:pulse 1.6s ease-in-out infinite}
  .status{display:flex;align-items:center;gap:8px;height:32px;color:#a1a1a1;font-size:12px}
  .status.live{color:#fff}
  .dot{width:8px;height:8px;background:#6b6b6b}
  .live .dot{background:var(--ui-accent);animation:pulse 1.6s ease-in-out infinite}
  @keyframes pulse{50%{opacity:.35}}
  .trained{color:var(--ui-accent)}
  .built-in{color:var(--phase-oracle)}
  .error{margin:0;padding:8px 12px;border-left:4px solid #ef4444;background:#232323;color:#fca5a5}
  .notice{margin:0;padding:8px 12px;border-left:4px solid var(--ui-accent);background:#232323}
  .empty,.nodata{margin:0;color:#a1a1a1}
  .nodata{height:150px;display:grid;place-items:center;font-size:12px}
  .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
  .tile{display:grid;gap:2px;padding:10px 12px;background:#232323;font-variant-numeric:tabular-nums}
  .tile b{font-size:22px;line-height:1.2}
  .label{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#a1a1a1}
  .muted{color:#a1a1a1;font-size:11px}
  .charts{display:grid;grid-template-columns:repeat(auto-fill,minmax(440px,1fr));gap:8px}
  .chart{background:#232323;padding:10px 12px 6px;min-width:0}
  h3{margin:0;font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.06em}
  h2{font-size:13px;font-weight:bold;margin:8px 0 0;text-transform:uppercase;letter-spacing:.06em}
  .chart p{margin:2px 0 6px}
  .legend{display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:#a1a1a1;margin-bottom:2px}
  .legend span,.tip div{display:inline-flex;align-items:center;gap:6px}
  i{display:inline-block;width:16px;border-top:2px solid var(--tone,#fff)}
  i.second{border-top-style:dashed}
  i.reference{border-top:2px dotted #6b6b6b}
  .plot{position:relative}
  svg{display:block;width:100%;height:auto;overflow:visible}
  svg text{fill:#a1a1a1;font-size:11px;font-variant-numeric:tabular-nums}
  .grid{stroke:#353535}
  .hero-tag{padding:0 6px;background:var(--tone);color:#171717}
  .axis{stroke:#6b6b6b}
  .reference{stroke:#6b6b6b;stroke-width:1.5;stroke-dasharray:2 4}
  .band{fill:var(--tone,#fff);fill-opacity:.18;stroke:none}
  .dot-mark{fill:var(--tone,#fff)}
  .whisker{stroke:var(--tone,#fff);stroke-width:1.5;stroke-opacity:.6}
  .main-chart .chart{padding-bottom:10px}
  .main-chart svg{max-height:340px}
  b.alarm{color:#fca5a5}
  .sources{display:grid;gap:8px;padding-bottom:12px}
  .source-row{display:grid;gap:4px}
  .source-label{font-size:12px;font-weight:bold}
  .source-bar{display:flex;height:26px;background:#353535;overflow:hidden}
  .source-bar span{min-width:0}
  .swatch{display:inline-block;width:12px;height:12px}
  .line{fill:none;stroke:var(--tone,#fff);stroke-width:2;stroke-linejoin:round}
  .line.second{stroke-dasharray:6 4}
  .mark{fill:var(--tone,#fff);stroke:#232323;stroke-width:2}
  .cross{stroke:#6b6b6b}
  .tip{position:absolute;top:8px;z-index:3;display:grid;gap:2px;padding:6px 9px;background:#000;border:1px solid #fff;font-size:11px;white-space:nowrap;pointer-events:none;font-variant-numeric:tabular-nums}
  table{width:100%;white-space:nowrap;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
  th{background:#414141;font-weight:bold}
  th,td{padding:5px 8px;text-align:right;border:0}
  tbody tr:nth-child(even){background:#232323}
  th:first-child,td:first-child{text-align:left}
  @media(max-width:980px){
    .controls,.controls:has(.running){grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
    .running{grid-column:1/-1;height:auto}
    .params,.charts{grid-template-columns:minmax(0,1fr)}
    .status{height:auto;overflow-wrap:anywhere}
    select{min-width:0}
  }
</style>
