<script>
  import boardImage from './assets/board.webp';
  import { boardSize } from './board-sites.ts';
  let { location, shipColor = null, width = location.type?.endsWith('region') ? 720 : 360, height = location.type?.endsWith('region') ? 480 : 240 } = $props();
  let x = $derived(Math.max(0, Math.min(boardSize.width - width, location.x - width / 2)));
  let y = $derived(Math.max(0, Math.min(boardSize.height - height, location.y - height / 2)));
</script>
<svg class="palace-closeup" viewBox={`${x} ${y} ${width} ${height}`} role="img" aria-label={shipColor ? `${shipColor} ship at ${location.name}` : `Map of ${location.name}`}><image href={boardImage} width={boardSize.width} height={boardSize.height} />{#if shipColor}<image href={`/assets/tokens/ship-${shipColor === 'orange' ? 'yellow' : shipColor}.webp`} x={location.x - boardSize.width * .025} y={location.y - boardSize.width * .025} width={boardSize.width * .05} height={boardSize.width * .05} />{/if}</svg>
<style>
  svg{display:block;width:100%;height:auto;flex-shrink:0;border-bottom:7px solid #000}
</style>
