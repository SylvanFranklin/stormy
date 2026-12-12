<script>
  let { lobby, color, token = false, sheet = false } = $props();
  let bot = $derived(lobby?.seats.find(seat => seat.color === color && seat.bot));
</script>

{#if bot}
  <span class:token class:sheet>
    <svg viewBox="0 0 16 18" aria-hidden="true">
      <path fill="#ef6047" d="M1 7Q0 0 8 0T15 7Q8 0 1 7Z"/>
      <path fill="currentColor" d="M2 9Q2 4 8 4T14 9V15L10 18V12L13 10L9 11L8 15L7 11L3 10L6 12V18L2 15Z"/>
    </svg>
    {bot.name?.startsWith('Bot') ? bot.name : 'Bot'}
  </span>
{/if}

<style>
  span {
    display:inline-flex;
    align-items:center;
    vertical-align:middle;
    gap:3px;
    padding:1px 6px;
    background:#241b1b;
    color:#ffda91;
    border-block:1px solid #bd884b;
    clip-path:polygon(4px 0,calc(100% - 4px) 0,100% 50%,calc(100% - 4px) 100%,4px 100%,0 50%);
    font:800 10px/1 Arial,sans-serif;
    letter-spacing:.06em;
    text-transform:uppercase;
    pointer-events:none;
    white-space:nowrap;
  }
  svg { width:1em; height:1.15em; }
  .sheet { position:absolute; left:57%; bottom:81.4%; font-size:clamp(9px, .9vw, 14px); }
  .token { position:absolute; left:50%; bottom:-9px; transform:translateX(-50%); font-size:9px; gap:2px; }
</style>
