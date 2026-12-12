<script>
  import { onMount, untrack } from 'svelte';
  import { boardViewBox, seaNodes, seaEdges, landRegions, seaRegions, seaNodeData } from './board-geometry.ts';
  import { boardSize } from './board-sites.ts';
  import { cyprusOutline } from './cyprus-outline.ts';
  // IDs can be supplied by any game feature; this layer never handles pointer events.
  let { nodes = [], edges = [], regions = [], debug = false, hoverSea = false, stormPosition = null, interactive = true, cyprusOneRegion = false } = $props();
  let svg;
  const nodesById = new Map(seaNodes.map(node => [node.id, node]));
  let hoveredNode = $state(null), hoveredRegion = $state(null), hoveredSea = $state(null);
  let stormSea = $state(null), departingSea = $state(null), slideDirection = $state(null);
  let previousStormPosition = null;
  function seaAt(position) {
    if (!svg || !position || !Number.isFinite(position.x) || !Number.isFinite(position.y)) return null;
    const x=position.x*boardSize.width, y=position.y*boardSize.height;
    const point=svg.createSVGPoint(); point.x=x; point.y=y;
    const path=[...svg.querySelectorAll('[data-sea]')].find(element=>element.isPointInFill(point));
    if (path) return path.dataset.sea;
    // Palace icons and other gaps may mask a sea; use a nearby classified grid point.
    const nearest=seaNodes.filter(node=>seaNodeData[node.id]?.sea).reduce((best,node)=>{
      const distance=(node.x-x)**2+(node.y-y)**2;
      return distance<best.distance ? {id:node.id,distance} : best;
    },{id:null,distance:120**2});
    return nearest.id ? seaNodeData[nearest.id].sea : null;
  }
  $effect(() => {
    const position = stormPosition;
    const nextSea = seaAt(position);
    untrack(() => {
      const previousSea = stormSea;
      if (nextSea && previousSea && nextSea !== previousSea && previousStormPosition && position) {
        const dx = position.x - previousStormPosition.x, dy = position.y - previousStormPosition.y;
        slideDirection = Math.abs(dx * boardSize.width) >= Math.abs(dy * boardSize.height)
          ? (dx >= 0 ? 'right' : 'left') : (dy >= 0 ? 'down' : 'up');
        departingSea = previousSea;
      } else {
        departingSea = null;
      }
      stormSea = nextSea;
      previousStormPosition = position;
    });
    const timer = setTimeout(() => { departingSea = null; }, 700);
    return () => clearTimeout(timer);
  });
  onMount(() => {
    if (!interactive) return;
    const board = svg.parentElement;
    const regionPaths = [...svg.querySelectorAll('[data-region]')];
    const seaPaths = [...svg.querySelectorAll('[data-sea]')];
    let frame = null, pointer = null;
    function clearHover() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null; pointer = null;
      hoveredNode = null; hoveredRegion = null; hoveredSea = null;
    }
    function updateHover() {
      frame = null;
      if (!pointer) return;
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const point = svg.createSVGPoint();
      point.x = pointer.x; point.y = pointer.y;
      const local = point.matrixTransform(matrix.inverse());
      const node = seaNodes.find(n => (n.x - local.x) ** 2 + (n.y - local.y) ** 2 <= 19 ** 2);
      hoveredNode = node?.id ?? null;
      hoveredRegion = regionPaths.find(path => path.isPointInFill(local))?.dataset.region ?? null;
      hoveredSea = !hoverSea || hoveredRegion ? null : seaPaths.find(path => path.isPointInFill(local))?.dataset.sea ?? null;
    }
    function move(event) {
      if (event.pointerType === 'touch' || event.buttons) { clearHover(); return; }
      pointer = {x:event.clientX, y:event.clientY};
      if (frame === null) frame = requestAnimationFrame(updateHover);
    }
    board.addEventListener('pointermove', move);
    board.addEventListener('pointerleave', clearHover);
    board.addEventListener('pointerdown', clearHover);
    return () => {
      clearHover();
      board.removeEventListener('pointermove', move);
      board.removeEventListener('pointerleave', clearHover);
      board.removeEventListener('pointerdown', clearHover);
    };
  });
  let nodeSet = $derived(new Set(nodes));
  let visibleNodes = $derived(debug ? seaNodes : seaNodes.filter(node => nodeSet.has(node.id)));
  let hoverNode = $derived(!debug && hoveredNode && !nodeSet.has(hoveredNode) ? nodesById.get(hoveredNode) : null);
  let visibleEdges = $derived.by(() => {
    if (debug) return seaEdges;
    if (!edges.length) return [];
    const selected = new Set(edges);
    return seaEdges.filter(edge => selected.has(edge.id));
  });
  let regionSet = $derived(new Set(regions));
  // With Cyprus as one region, both halves draw as one outline with no divider between them.
  let cyprusActive = $derived(regions.some(id => id.startsWith('cyprus-')));
  let cyprusHover = $derived(!!hoveredRegion?.startsWith('cyprus-'));
</script>

<svg bind:this={svg} class="highlights" data-slide={slideDirection} viewBox={boardViewBox} aria-hidden="true">
  {#each seaRegions as sea (sea.id)}
    <path class="sea-region" class:hover-sea={hoverSea && hoveredSea === sea.id} class:storm-sea={stormSea === sea.id || departingSea === sea.id} class:storm-arriving={!!departingSea && stormSea === sea.id} class:storm-departing={departingSea === sea.id} class:debug-sea={debug} data-sea={sea.id} d={sea.path} fill-rule="evenodd"/>
    <!-- Water enclosed by board art is tinted with its sea but not outlined. -->
    {#if sea.fillPath}<path class="sea-region sea-fill" class:hover-sea={hoverSea && hoveredSea === sea.id} class:storm-sea={stormSea === sea.id || departingSea === sea.id} class:storm-arriving={!!departingSea && stormSea === sea.id} class:storm-departing={departingSea === sea.id} class:debug-sea={debug} data-sea={sea.id} d={sea.fillPath} fill-rule="evenodd"/>{/if}
    {#if debug}<text class="region-label" x={sea.x} y={sea.y}>{sea.id}</text>{/if}
  {/each}
  {#each landRegions as region (region.id)}
      <path class:debug-region={debug} class:merged-half={cyprusOneRegion && !debug && region.id.startsWith('cyprus-')} class:active-region={regionSet.has(region.id)} class:hover-region={hoveredRegion === region.id} class="region" data-region={region.id} d={region.path}/>
      {#if debug}<text class="region-label" x={region.x} y={region.y}>{region.id}</text>{/if}
  {/each}
  {#if cyprusOneRegion && !debug}<path class="region" class:active-region={cyprusActive} class:hover-region={cyprusHover} d={cyprusOutline}/>{/if}
  {#each visibleEdges as edge (edge.id)}
      <line class:debug-edge={debug} class="edge" x1={edge.a.x} y1={edge.a.y} x2={edge.b.x} y2={edge.b.y}/>
      {#if debug}<text class="edge-label" x={(edge.a.x + edge.b.x)/2} y={(edge.a.y + edge.b.y)/2}>{edge.id}</text>{/if}
  {/each}
  {#each visibleNodes as node (node.id)}
    <circle class:debug-node={debug} class="node" cx={node.x} cy={node.y} r="19"/>
    {#if debug}<text class="node-label" x={node.x} y={node.y}>{node.id} {seaNodeData[node.id]?.shade ?? '?'}</text>{/if}
  {/each}
  {#if hoverNode}<circle class="node hover-node" cx={hoverNode.x} cy={hoverNode.y} r="19"/>{/if}
</svg>
<style>
  .highlights{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
  .sea-region{fill:#e8f5e9;fill-opacity:0;stroke:transparent;stroke-width:2}
  .hover-sea:not(.debug-sea),.storm-sea{fill:var(--season-color,#001f3f);fill-opacity:.3;stroke:color-mix(in srgb,var(--season-color,#001f3f),white 65%);stroke-opacity:.85}
  /* Reveal the destination in the direction of travel while the old sea recedes. */
  .storm-arriving,.storm-departing{animation-duration:.7s;animation-timing-function:ease-in-out;animation-fill-mode:both}
  [data-slide="right"] .storm-arriving,[data-slide="left"] .storm-departing{animation-name:reveal-right}
  [data-slide="right"] .storm-departing,[data-slide="left"] .storm-arriving{animation-name:reveal-left}
  [data-slide="down"] .storm-arriving,[data-slide="up"] .storm-departing{animation-name:reveal-down}
  [data-slide="down"] .storm-departing,[data-slide="up"] .storm-arriving{animation-name:reveal-up}
  .storm-departing{animation-direction:reverse}
  @keyframes reveal-right{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}
  @keyframes reveal-left{from{clip-path:inset(0 0 0 100%)}to{clip-path:inset(0)}}
  @keyframes reveal-down{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0)}}
  @keyframes reveal-up{from{clip-path:inset(100% 0 0 0)}to{clip-path:inset(0)}}
  @media(prefers-reduced-motion:reduce){.storm-arriving{animation:none}.storm-departing{animation:none;visibility:hidden}}
  .sea-region.sea-fill{stroke:none}
  .debug-sea{fill:#73c5c9;fill-opacity:.12;stroke:#315e70;stroke-opacity:.7}
  .region{fill:#f6c85e;fill-opacity:0;stroke:transparent;stroke-width:3}
  .active-region{fill-opacity:.35;stroke:#fff0aa;stroke-opacity:.8}
  .hover-region:not(.active-region):not(.debug-region){fill:#e9b85a;fill-opacity:.16;stroke:#c28b38;stroke-opacity:.45;stroke-width:2}
  .region.merged-half{fill-opacity:0!important;stroke:transparent!important}
  .edge{stroke:#fff0a3;stroke-opacity:.8;stroke-width:9;stroke-linecap:round}
  .node{fill:#ffe078;fill-opacity:.6;stroke:#fff5c5;stroke-width:3}
  .hover-node{fill:#fff0b5;fill-opacity:.25;stroke:#fff4cb;stroke-opacity:.75;stroke-width:2}
  .debug-region{fill:#e5a43b;fill-opacity:.23;stroke:#b65d1f;stroke-width:2}
  .debug-edge{stroke:#443b74;stroke-opacity:.6;stroke-width:3}
  .debug-node{fill:#fff2b0;fill-opacity:.8;stroke:#443b74;stroke-width:2}
  text{font-family:Arial,sans-serif;text-anchor:middle;dominant-baseline:middle;paint-order:stroke;stroke:#fff8df;stroke-width:2;stroke-linejoin:round;fill:#29233c}
  .region-label{font-size:15px;font-weight:bold;stroke-width:4}
  .node-label{font-size:10px;font-weight:bold}
  .edge-label{font-size:5px;stroke-width:1.5}
</style>
