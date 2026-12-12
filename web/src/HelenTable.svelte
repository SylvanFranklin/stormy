<script>
  let { selected, successfulSack = false } = $props();
</script>

<table class="helen-table" aria-label="Helen exchange rules">
  <thead><tr><td class="corner" aria-hidden="true"></td><th scope="col">+Palace</th><th scope="col">-Palace</th></tr></thead>
  <tbody>
    <tr><th scope="row">+Ship</th><td class:selected={selected === 'both'}><strong>Compare and swap</strong><br>You may compare Helens and swap them.</td><td class:selected={selected === 'ship'}>{#if successfulSack}<strong>Keep</strong><br>You keep the Helen on your ship.{:else}<strong>Replace</strong><br>The palace replaces your Helen with one from the nearest palace.{/if}</td></tr>
    <tr><th scope="row">-Ship</th><td class:selected={selected === 'palace'}>{#if successfulSack}<strong>Take</strong><br>Take the Helen from this palace.{:else}<strong>Receive</strong><br>The palace gives you the Helen from the nearest palace.{/if}</td><td class:selected={selected === 'neither'}>{#if successfulSack}<strong>No Helen</strong><br>Neither has a Helen; continue.{:else}<strong>Look</strong><br>You may look at a Helen at any palace.{/if}</td></tr>
  </tbody>
</table>

<style>
  .helen-table{flex:none;width:100%;border-collapse:collapse;table-layout:fixed;font:13px/1.35 Georgia,serif;color:#171717}
  th,td{border:1px solid #000;padding:6px;vertical-align:top;text-align:left;overflow-wrap:anywhere}
  .helen-table{--emphasis:var(--season-color, #001f3f)}
  th{background:var(--emphasis);color:var(--season-ink, #fff3e1);font-weight:normal} .corner{width:19%;border:0;background:transparent}
  td{background:var(--paper)} td strong{font-weight:bold;color:color-mix(in srgb, var(--emphasis), #000 15%)}
  td.selected{background:color-mix(in srgb, var(--emphasis) 16%, var(--paper));box-shadow:inset 0 0 0 3px var(--emphasis)}
</style>
