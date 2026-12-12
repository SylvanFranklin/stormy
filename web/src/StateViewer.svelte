<script>
  import { savedSeat } from './saved-seats.ts';
  import { onMount } from 'svelte';
  const room = new URLSearchParams(location.search).get('room');
  let state = $state(null), status = $state('Loading…');
  onMount(() => {
    if (!room) { status = 'Add a room ID to the URL, for example /state?room=YOUR_ROOM_ID.'; return; }
    const token = savedSeat(room);
    if (!token) { status = 'Open this page in the browser you joined with.'; return; }
    let stopped = false, timer;
    async function refresh() {
      try {
        const response = await fetch(`/api/state?room=${encodeURIComponent(room)}`, {cache:'no-store', headers:{Authorization:`Bearer ${token}`}});
        if (!response.ok) { status = response.status === 404 ? 'Room not found.' : 'Unable to load game state.'; state = null; }
        else { const data = await response.json(); if (!stopped) { state = data; status = 'Live · refreshes every 2 seconds'; } }
      } catch { if (!stopped) status = 'Unable to load game state. Retrying…'; }
      if (!stopped) timer = setTimeout(refresh, 2000);
    }
    refresh();
    return () => { stopped = true; clearTimeout(timer); };
  });
  function label(key) { return key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase()); }
</script>
<svelte:head><title>Game state · Stormy Seas</title><meta name="theme-color" content="#171717"></svelte:head>
<main>
  <header><div><p class="eyebrow">STORMY SEAS</p><h1>Game state</h1><p class="status" role="status">{status}</p></div>{#if room}<a href={`/?room=${encodeURIComponent(room)}`}>Back to game</a>{/if}</header>
  {#if state}
    <p class="notice">This view includes hidden game information, including deck order and Helen identities.</p>
    <div class="sections">{#each Object.entries(state) as [key, value] (key)}<details open={key === 'game' || key === 'decks'}><summary><span>{label(key)}</span><span class="type">{Array.isArray(value) ? `${value.length} items` : value && typeof value === 'object' ? `${Object.keys(value).length} entries` : ''}</span></summary><pre>{JSON.stringify(value, null, 2)}</pre></details>{/each}</div>
  {/if}
</main>
<style>
  :global(*){box-sizing:border-box}:global(body){margin:0;background:#171717;color:#e7ddcb;font-family:Georgia,serif}main{max-width:1200px;margin:auto;padding:clamp(20px,4vw,48px)}header{display:flex;justify-content:space-between;gap:24px;align-items:start;border-bottom:1px solid #514b42;padding-bottom:22px}h1{font-weight:normal;font-size:clamp(32px,5vw,48px);margin:4px 0 8px}.eyebrow{font:11px Arial,sans-serif;letter-spacing:.14em;color:#e99d22;margin:0}.status,.notice{font:14px/1.5 Arial,sans-serif;color:#bfb6a9}.status{margin:0}a{color:#edc887;white-space:nowrap;padding-top:8px}.notice{margin:22px 0}.sections{display:grid;gap:10px}details{background:#252525;border:1px solid #42403c}summary{cursor:pointer;padding:15px 18px;font-size:18px}summary span:first-child{margin-left:7px}.type{float:right;font:12px Arial,sans-serif;color:#bfb6a9;padding-top:3px}pre{margin:0;border-top:1px solid #42403c;padding:18px;overflow:auto;max-height:60vh;color:#e7ddcb;font:13px/1.5 ui-monospace,monospace;white-space:pre}summary:focus-visible,a:focus-visible{outline:2px solid #e99d22;outline-offset:3px}@media(max-width:600px){header{flex-direction:column;gap:8px}}
</style>
