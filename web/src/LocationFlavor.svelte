<script>
  import flavor from './location-flavor.json';
  let { kind, id } = $props();
  let passages = $derived(flavor[kind]?.[id] || []);
</script>

{#if passages.length}
  <div class="location-flavor">
    {#each passages as passage}
      <div class="passage">{#each passage.split('_') as part, i}{#if i % 2}<em>{part}</em>{:else}{part}{/if}{/each}</div>
    {/each}
  </div>
{/if}

<style>
  .location-flavor { text-transform: none; font: 16px/1.5 Georgia, serif; }
  .passage { margin: 16px 0 0; white-space: pre-line; }
</style>
