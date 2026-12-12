<script>
  import { pirateHideouts } from './intercept.ts';
  import { boardViewBox, landRegions, seaRegions } from './board-geometry.ts';
  import { wreckSites } from './board-sites.ts';
  import { gridNodes } from './voyage.ts';
  import { palaces } from './palaces.ts';
  import { seaDataForNode } from './sea-data.ts';
  import { cyprusOutline } from './cyprus-outline.ts';
  let { oninspect, cyprusOneRegion = false } = $props();
  // With Cyprus as one region, either half opens one Cyprus preview with the Cyprus South text.
  const cyprusSouth = landRegions.find(region => region.id === 'cyprus-south');
  const cyprusWhole = {...cyprusSouth, x:1080, y:520, name:'Cyprus', type:'land-region', path:cyprusOutline};
  const name = id => id.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
  const circles = gridNodes.filter(node => !palaces.some(palace => palace.node === node.id));
  const hideouts = pirateHideouts;
  function activate(event, item) { if (event.type === 'click' || event.key === 'Enter' || event.key === ' ') { if (event.type !== 'click') event.preventDefault(); oninspect(item); } }
</script>
<svg class="inspect-layer" viewBox={boardViewBox} aria-label="Inspect board locations">
  {#each seaRegions as region}
    <path d={`${region.path} ${region.fillPath ?? ''}`} fill-rule="evenodd" role="button" tabindex="0" aria-label={`Inspect ${name(region.id)} sea region`} onclick={event => activate(event, {...region, name:name(region.id), type:'sea-region'})} onkeydown={event => activate(event, {...region, name:name(region.id), type:'sea-region'})}/>
  {/each}
  {#each landRegions.filter(region => !cyprusOneRegion || !region.id.startsWith('cyprus-')) as region}
    <path d={region.path} role="button" tabindex="0" aria-label={`Inspect ${region.label} land region`} onclick={event => activate(event, {...region, name:region.label, type:'land-region'})} onkeydown={event => activate(event, {...region, name:region.label, type:'land-region'})}/>
  {/each}
  {#if cyprusOneRegion}
    <path d={cyprusWhole.path} role="button" tabindex="0" aria-label="Inspect Cyprus land region" onclick={event => activate(event, cyprusWhole)} onkeydown={event => activate(event, cyprusWhole)}/>
  {/if}
  {#each circles as node}
    <circle cx={node.x} cy={node.y} r="19" role="button" tabindex="0" aria-label={`Inspect sea circle ${node.col}, ${node.row}`} onclick={event => activate(event, {...node, name:'Sea circle', detail:seaDataForNode(node.id)?.shade, type:'sea-circle'})} onkeydown={event => activate(event, {...node, name:'Sea circle', detail:seaDataForNode(node.id)?.shade, type:'sea-circle'})}/>
  {/each}
  {#each hideouts as site}
    <circle cx={site.x} cy={site.y} r="32" role="button" tabindex="0" aria-label="Inspect pirate hideout" onclick={event => activate(event, {...site, name:'Pirate hideout', type:'pirate-hideout'})} onkeydown={event => activate(event, {...site, name:'Pirate hideout', type:'pirate-hideout'})}/>
  {/each}
  <circle cx="953" cy="975" r="50" role="button" tabindex="0" aria-label="Inspect Proteus’ Island" onclick={event => activate(event, {x:953,y:975,name:'Proteus’ Island',type:'proteus-island'})} onkeydown={event => activate(event, {x:953,y:975,name:'Proteus’ Island',type:'proteus-island'})}/>
  {#each Object.entries(wreckSites) as [sea, site]}
    <circle cx={site.x} cy={site.y} r="36" role="button" tabindex="0" aria-label={`Inspect shipwreck location in ${name(sea)}`} onclick={event => activate(event, {...site, name:'Shipwreck location', detail:name(sea), type:'shipwreck-location'})} onkeydown={event => activate(event, {...site, name:'Shipwreck location', detail:name(sea), type:'shipwreck-location'})}/>
  {/each}
</svg>
<style>
.inspect-layer{position:absolute;z-index:1;inset:0;width:100%;height:100%}.inspect-layer path,.inspect-layer circle{fill:transparent;stroke:transparent;cursor:pointer;outline:none}.inspect-layer :is(path,circle):focus-visible{stroke:#e99d22;stroke-width:4;outline:none}
</style>
