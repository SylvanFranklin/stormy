<script>
  import boardImage from './assets/board.webp';
  import HelenTable from './HelenTable.svelte';
  import { heroNames } from './heroes.ts';
  import { palaces, palaceById } from './palaces.ts';
  import { boardSize } from './board-sites.ts';
  import { rumorsLooksRemaining } from './rumors-of-helen.ts';
  let { helenWilling = true, onselect, look, reveal, connected, oncontinue, continueLabel = 'Continue', helenCase = null, helens = [], optional = false, expertCardPath = null, sacked = false } = $props();
  let token = $derived(helens.find(item => item.id === (reveal?.tokenId || look?.tokenId)));
  let palace = $derived(palaceById(token?.palaceId));
  // Card-driven looks show the card art across the top until a Helen is revealed.
  let cardArt = $derived(['hospitality-rumors','hospitality-omen'].includes(look?.source) ? look?.card : look?.source === 'fugitive-diviner' ? expertCardPath : null);
  const tokenSize = boardSize.width * .04;
  // Regional looks name their regions; any face-down Helen on the board is otherwise eligible.
  let where = $derived(look?.regions ? `in ${look.regions.map(region => region[0].toUpperCase() + region.slice(1)).join(', ').replace(/, ([^,]*)$/, ' or $1')}` : 'on the board');
</script>
<div class="helen-look" role="dialog" tabindex="-1" aria-label={look?.source === 'escape' ? 'Remove a Helen' : 'Look at a Helen'} aria-describedby="helen-look-instructions">
  {#if look?.source === 'escape'}
    <p id="helen-look-instructions">Choose a Helen at a palace on the map or on a ship below, then remove it. You may also skip.</p>
    {#if look.tokenId}<p>Selected: {token?.owner ? `${heroNames[token.owner]}’s ship` : palace?.name || 'Palace'}</p>{/if}
    {#if helens.some(item => item.owner)}
      <div class="escape-ships" aria-label="Helens on ships">
        {#each helens.filter(item => item.owner) as shipToken (shipToken.id)}
          <button class:selected={look.tokenId === shipToken.id} disabled={!connected} onclick={() => onselect(shipToken.id)}><img class:unwilling={!helenWilling} src={shipToken.identity ? `/assets/tokens/helen-${shipToken.identity}.webp` : '/assets/tokens/helen-back.webp'} alt="">{heroNames[shipToken.owner]}’s ship</button>
        {/each}
      </div>
    {/if}
  {:else}
  <div class="city-preview">
    {#if reveal && palace}
      <svg viewBox={`${Math.max(0, Math.min(boardSize.width - 360, palace.x - 180))} ${Math.max(0, Math.min(boardSize.height - 240, palace.y - 120))} 360 240`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`The Helen at ${palace.name} is ${reveal.identity.replaceAll('-', ' ')}`}>
        <image href={boardImage} width={boardSize.width} height={boardSize.height} />
        <image href={`/assets/tokens/helen-${reveal.identity}.webp`} x={palace.x - tokenSize / 2} y={palace.y - tokenSize / 2} width={tokenSize} height={tokenSize} transform={helenWilling ? undefined : `rotate(180 ${palace.x} ${palace.y})`} />
      </svg>
    {:else if cardArt}
      <img class="card-art" src={cardArt} alt="">
    {:else if look?.source === 'helen' && sacked}
      <div class="sacked-city"><img src="/assets/sackedcity.png" alt="Sacked city"></div>
    {:else if look?.source === 'helen'}
      <img class="helen-search" src="/assets/helen-search.webp" alt="Searching for Helen">
    {:else}
      <div class="city-placeholder" aria-hidden="true"></div>
    {/if}
  </div>
  {#if look?.source === 'helen'}<HelenTable selected={helenCase} />{/if}
  {#if look?.source === 'caution' && look.card}<div class="caution-card"><img src={look.card} alt="A Caution to All theme card"></div>{/if}
  {#if look?.source === 'helen'}
    <p><strong>Rumor of Helen:</strong> Your Host tells you what he has heard of Helen’s whereabouts. Click on any Helen to examine.</p>
  {/if}
  <p id="helen-look-instructions">{reveal ? (look?.remaining > 1 ? `Choose another Helen ${where}, or continue. You may look at ${look.remaining - 1} more.` : 'Continue to turn this Helen face down.') : look?.source === 'hospitality-omen' ? 'Click any Helen to examine.' : `Click any face-down Helen ${where} to flip it${optional ? ', or continue without looking' : ''}.`}</p>
  {#if !reveal}
  {:else if look?.source === 'hospitality-rumors' && look.card}
    <section class="rumors-card" aria-labelledby="rumors-looks-title">
      <h2 id="rumors-looks-title">{rumorsLooksRemaining(look)} / 3 looks remaining</h2>
      <img src={look.card} alt="Rumors of Helen hospitality card">
    </section>
  {:else if look?.source === 'hospitality-omen' && look.card}
    <section class="rumors-card" aria-label="Favorable Omen hospitality card">
      <img src={look.card} alt="Favorable Omen hospitality card">
    </section>
  {:else if look?.source === 'fugitive-diviner' && expertCardPath}
    <section class="rumors-card" aria-label="Fugitive Diviner hospitality card">
      <img src={expertCardPath} alt="Fugitive Diviner hospitality card">
    </section>
  {/if}
  {/if}
  <button disabled={!connected || (!optional && (!look?.tokenId || !reveal))} onclick={oncontinue}>{continueLabel}</button>
</div>
<style>
.escape-ships{display:flex;flex-wrap:wrap;gap:8px}.escape-ships button{display:flex;align-items:center;gap:8px;width:auto}.escape-ships button.selected{outline:3px solid #e99d22}.escape-ships img{width:48px;height:48px}.escape-ships img.unwilling{rotate:180deg}
.helen-look{padding:18px;color:#171717;display:grid;gap:16px}.helen-look p{position:static!important;width:auto!important;height:auto!important;overflow:visible!important;clip-path:none!important;white-space:normal!important;margin:0!important;font:15px/1.45 Arial,sans-serif}.city-preview{flex:none;width:calc(100% + 36px);margin:-18px -18px 0;border-bottom:7px solid #000}.city-preview svg,.city-placeholder,.helen-search{display:block;width:100%;aspect-ratio:3/2}.helen-look .city-preview img.helen-search{object-fit:cover}.card-art{display:block;width:100%;height:auto}.sacked-city{display:flex;justify-content:center;align-items:center;width:100%;aspect-ratio:3/2;background:linear-gradient(110deg,var(--phase-sack) 20%,color-mix(in srgb,var(--phase-sack),white 22%) 50%,var(--phase-sack) 80%);background-size:250% 100%}.sacked-city img{width:80%;height:80%;object-fit:contain}.caution-card img{display:block;width:100%;max-width:320px;height:auto;margin:0 auto}.rumors-card{margin:0 -18px;text-align:center}.rumors-card h2{margin:0 18px 12px;font:600 18px/1.2 Arial,sans-serif}.rumors-card img{display:block;width:100%;height:auto;margin:0}.helen-look button{width:100%;padding:10px;border:1px solid var(--interaction-color, var(--season-color, #001f3f));background:var(--interaction-color, var(--season-color, #001f3f));color:var(--interaction-ink, var(--season-ink, #fff3e1));font:inherit;cursor:pointer}.helen-look button:disabled{opacity:.5;cursor:not-allowed}
</style>
