<script>
  // One frame for every welcome-screen step: a back slot, heading, body and actions.
  // The back button only takes space on steps that have one. A step with no
  // heading or back button, like the splash, shows only its body and actions.
  let { title = '', lede = '', onback = null, backLabel = '← Back', children, actions, wide = false } = $props();
  let bare = $derived(!title && !lede && !onback);
  // Escape goes back, as the back button does. A handler that uses Escape itself calls preventDefault.
  function onkeydown(event) {
    if (event.key !== 'Escape' || !onback || event.defaultPrevented || event.repeat) return;
    event.preventDefault(); onback();
  }
</script>

<svelte:window {onkeydown}/>

<section class="panel" class:wide class:bare aria-label={title || undefined}>
  {#if !bare}
    <!-- The back slot always takes space, so the heading sits at the same height on every step. -->
    <div class="back-slot">{#if onback}<button type="button" class="back" onclick={onback}>{backLabel}</button>{/if}</div>
    <header>
      {#if title}<h1>{title}</h1>{/if}
      {#if lede}<p class="lede">{lede}</p>{/if}
    </header>
  {/if}
  <div class="body">{@render children?.()}</div>
  {#if actions}<div class="actions">{@render actions()}</div>{/if}
</section>

<style>
  .panel{box-sizing:border-box;justify-self:center;width:min(100%,460px);display:grid;align-content:start;background:#FCF8E7;border:7px solid #000;padding:24px 32px 32px;box-shadow:0 18px 50px #0006}.panel.wide{width:min(100%,860px)}  .back-slot{min-height:1.6rem;margin-bottom:12px}
  .back{background:transparent;border:0;color:#171717;padding:0;font:inherit;cursor:pointer}
  .back:hover{text-decoration:underline;text-underline-offset:3px}
  h1{font-size:2.4rem;font-weight:normal;margin:0 0 8px;line-height:1.15}
  .lede{color:#38342d;line-height:1.5;margin:0}
  .body{min-height:0;margin-top:12px}
  .actions{display:grid;gap:10px;margin-top:24px}
  .bare{padding-top:32px}
  .bare .body{margin-top:0}
  .bare .body:empty{display:none}
  .bare .body:empty + .actions{margin-top:0}
  @media(max-width:520px){.panel{padding:16px 20px 24px;border-width:5px}.bare{padding-top:24px}h1{font-size:2rem}}
</style>
