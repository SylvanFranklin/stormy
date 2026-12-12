<script>
  let { children } = $props();
</script>
<section class="card-tray" aria-label="Cards and decks"><div class="hand-area" aria-label="Your cards">{@render children()}</div></section>
<style>
.card-tray{grid-area:hands;display:flex;align-items:center;min-width:0;background:var(--paper);border:7px solid #000}.hand-area{--card-gap:6px;display:flex;align-items:center;gap:var(--card-gap);flex:1;min-width:0;min-height:calc(clamp(64px,8vw,90px) * 1.4 + 16px);overflow-x:auto;padding:8px var(--card-gap)}
:global(.card-hand){position:relative;display:flex;align-items:center;gap:var(--card-gap);flex:none}:global(.hand-card){position:relative;flex:none;width:clamp(64px,8vw,90px)}:global(.card-face){display:block;width:100%;padding:0;border:0;background:transparent;line-height:0;cursor:pointer}:global(.card-face img){display:block;width:100%;height:auto;aspect-ratio:5/7}:global(.card-face:focus-visible){outline:2px solid #b47b16;outline-offset:2px}
@media(max-width:700px){.hand-area{--card-gap:4px;min-height:94px;padding:5px var(--card-gap)}:global(.hand-card){width:60px}}
</style>
