<script>
  import { boardSize } from './board-sites.ts';
  import visitorPlacements from './palace-visitors.json';
  let { palace, helenWilling = true, alliances = [], sacked = [], hiddenOwners = [], visitors = [], helens = [], admin = false, looking = false, searching = false, connected = false, lookReveal = null, viewed = [], onadmin, oninspect, onlook, onmove, reachable = false, voyage = false, queueing = false, choosingDestination = false, destinationLabel = undefined, destinationEligible = false, ondestination, rearranging = false, highlightHelens = false, onHelenDown, onHelenMove, onHelenUp } = $props();
  import { heroColors } from './heroes.ts';
  // Placements come from scripts/place-palace-visitors.py, in board pixels.
  const stackSize = boardSize.width * .04, cube = boardSize.width * .05 / 4, cubeGap = stackSize * .06, cluster = cube * 2 + cubeGap;
  // Each palace bobs its Helen on its own beat.
  const bobDelay = -Math.random() * 2, bobTime = .85 + Math.random() * .5;
  let visitorPlacement = $derived(visitorPlacements[palace.id] ?? {angle:0, distance:stackSize * .65});
  let items = $derived([
    ...alliances.map(color => ({src:`/assets/tokens/ally-${color === 'orange' ? 'yellow' : color}.webp`, label:`${color} alliance`, ally:true})),
    ...sacked.map(color => ({src:`/assets/tokens/sacked-${color}.webp`, label:`${color} sacked`})),
    ...helens.map(token => ({src:lookReveal?.tokenId === token.id ? `/assets/tokens/helen-${lookReveal.identity}.webp` : '/assets/tokens/helen-back.webp', label:'Face-down Helen', token}))
  ]);
</script>
<div class="stack" style:--bob-delay={`${bobDelay}s`} style:--bob-time={`${bobTime}s`} data-palace-drop={rearranging ? palace.id : undefined} class:reachable class:hide-helen-on-hover={!searching && !looking && !rearranging} class:helen-raised={highlightHelens && (helens.length > 0 || rearranging)} style:left={`${palace.x / boardSize.width * 100}%`} style:top={`${palace.y / boardSize.height * 100}%`} style:--direction={palace.x / boardSize.width > .65 ? -1 : 1}>
  {#if choosingDestination}
    {#if destinationEligible}<button class="destination" aria-label={destinationLabel || `Move to ${palace.name}`} onclick={ondestination} disabled={!connected}></button>{/if}
  {:else if !looking && !(voyage && sacked.length)}<button class="admin-target" aria-label={reachable ? queueing ? `Queue selected voyage card for ${palace.name}` : `Sail to ${palace.name}` : `Inspect ${palace.name}`} onclick={(event) => { if (admin && event.shiftKey) onadmin(event); else if (reachable) onmove(); else oninspect(event); }}></button>{/if}
  {#if visitors.length}
    <div class="visitors" style:transform={`rotate(${visitorPlacement.angle}deg)`}><div class="visitor-cluster" role="img" aria-label={`Visited by ${visitors.join(', ')}`} style:top={`${50 + visitorPlacement.distance / stackSize * 100}%`} style:width={`${cluster / stackSize * 100}%`}>{#each visitors as color, index (color)}<span class="visitor" style:--cube={`var(--${heroColors[color]}-dark)`} style:left={`${index % 2 * (cube + cubeGap) / cluster * 100}%`} style:top={`${Math.floor(index / 2) * (cube + cubeGap) / cluster * 100}%`} style:width={`${cube / cluster * 100}%`}></span>{/each}</div></div>
  {/if}
  {#if items.length}
    <div class="items">
      <!-- Keep the token beneath Helen available as she spins away. -->
      {#each (helens.length && items.length > helens.length ? [items[items.length - helens.length - 1], items.at(-1)] : items.slice(-1)) as item}
        {#if item.token && looking && !choosingDestination}
          <button class="token look" disabled={!connected || viewed.includes(item.token.id)} aria-label={`Look at the Helen at ${palace.name}`} onclick={() => onlook(item.token.id)}><img class:unwilling={!helenWilling} src={item.src} alt="" draggable="false"></button>
        {:else if item.token && rearranging && !choosingDestination}
          <button class="token look drag-helen" aria-label={`Drag Helen from ${palace.name}`} data-press-ignore onpointerdown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); onHelenDown(event,item.token.id); }} onpointermove={onHelenMove} onpointerup={onHelenUp} onpointercancel={() => onHelenUp(null)}><img class:unwilling={!helenWilling} src={item.src} alt="" draggable="false"></button>
        {:else if item.ally && !looking && !choosingDestination}<button class="token ally" aria-label={`Inspect ${palace.name} ${item.label}`} onclick={(event) => oninspect(event)}><img src={item.src} alt="" draggable="false"></button>
        {:else}<img class="token" class:helen-token={!!item.token} class:unwilling={!!item.token && !helenWilling} src={item.src} alt={item.label} draggable="false">{/if}
      {/each}
    </div>
  {/if}
  <!-- The hidden token lies on top of every other token at the palace. -->
  {#if hiddenOwners.length}<img class="token hidden-token" src="/assets/tokens/hidden-square.webp" alt="Hidden palace" draggable="false">{/if}
</div>
<style>
.unwilling{rotate:180deg}
.token.helen-token{transition:transform .18s ease-in, opacity .18s ease-in}.hide-helen-on-hover:hover .helen-token{transform:rotate(270deg) scale(0);opacity:0}
.stack.stack.helen-raised{z-index:7}
.drag-helen{touch-action:none;cursor:grab}.destination{position:absolute;inset:-20%;width:140%;height:140%;border:2px solid #e99d22;border-radius:50%;background:#e99d2244;cursor:pointer;pointer-events:auto}.destination:focus-visible{outline:3px solid white;outline-offset:2px}.stack{position:absolute;width:4%;aspect-ratio:1;transform:translate(-50%,-50%);z-index:3;line-height:0;pointer-events:none}.stack.reachable{z-index:4}.admin-target{position:absolute;inset:-12%;width:124%;height:124%;border:0;border-radius:50%;background:transparent;cursor:pointer;pointer-events:auto}.stack.reachable .admin-target{inset:-20%;width:140%;height:140%}.items{position:absolute;inset:0;pointer-events:none}.admin-target:focus-visible{outline:2px solid #e99d22;outline-offset:3px}.token{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;pointer-events:none;transition:transform .2s cubic-bezier(.22,1,.36,1)}.ally{pointer-events:auto;padding:0;border:0;background:transparent;cursor:pointer}.ally img{display:block;width:100%}.ally:focus-visible{outline:3px solid #e99d22;outline-offset:2px}.look{pointer-events:auto;padding:0;border:2px solid #e99d22;border-radius:50%;background:transparent;cursor:pointer}.look img{display:block;width:100%}.look:disabled{cursor:default}.look:not(.drag-helen):not(:disabled){animation:helen-bob var(--bob-time,1s) ease-in-out var(--bob-delay,0s) infinite alternate}@keyframes helen-bob{from{transform:translateY(6%)}to{transform:translateY(-10%)}}.look:focus-visible{outline:3px solid #fff;outline-offset:2px}.visitors{position:absolute;inset:0;pointer-events:none}.visitor-cluster{position:absolute;left:50%;aspect-ratio:1;transform:translateX(-50%)}.visitor{position:absolute;aspect-ratio:1;box-sizing:border-box;border:1px solid color-mix(in srgb,var(--cube) 55%,#000);border-radius:12%;background:linear-gradient(135deg,color-mix(in srgb,var(--cube) 75%,#fff),var(--cube) 55%,color-mix(in srgb,var(--cube) 80%,#000));box-shadow:0 1px 2px #0009}@media(prefers-reduced-motion:reduce){.token,.token.helen-token{transition:none}}
</style>
