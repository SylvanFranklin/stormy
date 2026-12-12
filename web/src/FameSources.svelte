<script>
  import { isEvolutionary } from './bot-config.ts';
  let { games, seats, model } = $props();
  const sources = [
    ['shipGifts', 'Ship gifts', '#66bcf5'], ['allyGifts', 'Ally gifts', '#65d9c3'],
    ['alliances', 'Alliances', '#a4d87d'], ['sacks', 'Sacks', '#ff896e'],
    ['trial', 'Trial tokens', '#bb9afa'], ['helen', 'Helen', '#f4cb67'],
    ['experts', 'Experts', '#f29cca'], ['phantoms', 'Phantoms', '#a8b4c4'],
  ];
  const rows = $derived.by(() => {
    const groups = new Map();
    seats.forEach((config, seat) => {
      const name = isEvolutionary(config.policy) ? model(config) : config.policy ? 'PPO · ' + config.policy : 'Built-in ' + model(config);
      const group = groups.get(name) ?? {name, count: 0, total: 0, sums: sources.map(() => 0)};
      for (const game of games) {
        const player = game.players[seat];
        if (!player?.fameSources) continue;
        group.count++;
        group.total += player.fame;
        sources.forEach(([key], i) => group.sums[i] += player.fameSources[key]);
      }
      if (group.count) groups.set(name, group);
    });
    return [...groups.values()].map(group => ({
      ...group, leader: group.sums.indexOf(Math.max(...group.sums)),
      shares: group.sums.map(value => group.total ? 100 * value / group.total : 0),
    }));
  });
</script>

{#if rows.length}
  <section aria-label="Fame by model">
    <h3>Fame by model <span>Average points per seat · completed games · {games[0].players[0]?.rivalTokensOnly ? 'only rivals’ trial tokens score' : 'includes starting trial tokens'}</span></h3>
    <table>
      <thead><tr><th>Model</th><th>Fame</th><th>Leading source</th>
        {#each sources as [, label, color]}<th style:color>{label}</th>{/each}
      </tr></thead>
      <tbody>
        {#each rows as row (row.name)}
          <tr>
            <td title={row.name + ' · ' + row.count + ' seat results'}>{row.name}</td>
            <td><b>{(row.total / row.count).toFixed(1)}</b></td>
            <td class="mix">
              {#if row.total}
                <div class="bar">{#each sources as [, label, color], i}
                  <span style:background={color} style:width="{row.shares[i]}%" title="{label} · {row.shares[i].toFixed(1)}%"></span>
                {/each}</div>
                <b style:color={sources[row.leader][2]}>{sources[row.leader][1]} {Math.round(row.shares[row.leader])}%</b>
              {:else}–{/if}
            </td>
            {#each sources as [, label, color], i}
              <td title="{label} · {row.shares[i].toFixed(1)}% of fame" style:color={row.sums[i] ? color : '#858585'}>
                {(row.sums[i] / row.count).toFixed(1)}
              </td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </section>
{:else if games.length}
  <p>Fame sources weren’t recorded for this run.</p>
{/if}

<style>
  section,p{margin:0 0 20px;overflow-x:auto;white-space:nowrap;font-size:12px}
  h3{margin:0 0 8px;font-size:13px}
  h3 span,p{color:#aaa;font-size:11px;font-weight:normal}
  h3 span{margin-left:12px}
  table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
  th,td{text-align:right;padding:6px}
  th{background:#292929;font-size:11px}
  td{border-bottom:1px solid #333}
  :is(th,td):first-child,:is(th,td):nth-child(3){text-align:left}
  td:first-child{max-width:25ch;overflow:hidden;text-overflow:ellipsis}
  .mix{width:28%}
  .bar{display:inline-flex;vertical-align:middle;width:calc(100% - 128px);min-width:90px;height:10px;margin-right:8px}
  @media(max-width:1360px){th,td{font-size:11px;padding:6px 4px}}
</style>
