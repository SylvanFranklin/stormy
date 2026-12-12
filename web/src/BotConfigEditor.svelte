<script module>
  // Trained networks the server can play (/api/bot-policies), fetched once per page.
  let policyList = null;
  export const loadPolicies = () => policyList ??= fetch('/api/bot-policies').then(response => response.ok ? response.json() : {policies: []}).then(data => data.policies.map(item => item.name)).catch(() => []);
</script>

<script>
  // Settings for one bot: a difficulty slider that applies a preset, and one slider per feature.
  // The difficulty's color marks the card, so seats are easy to tell apart; accent ({color, ink}) replaces it (the Bot lab uses hero colors).
  import { untrack } from 'svelte';
  import { diplomacyPolicy, isEvolutionary, botDifficulties, botFeatures, botPreset } from './bot-config.ts';
  let { config = $bindable(), label, open = false, accent = null } = $props();
  // Local state: a re-render must not close the features list while a slider moves.
  let expanded = $state(untrack(() => open));
  const tone = $derived(botDifficulties[config.difficulty]);
  const custom = $derived(botFeatures.some(feature => config[feature.key] !== tone.config[feature.key]));
  function setDifficulty(value) { config = botPreset(Number(value)); }
  function setFeature(key, value) { config = {...config, [key]: Number(value)}; }
  // A trained network plays the bot's moves; its difficulty plays only if the network's weights are missing.
  let policies = $state([]);
  loadPolicies().then(names => { policies = names; });
  function setPolicy(name) { const {policy: _old, ...rest} = config; config = name ? {...rest, policy: name, helenMemory: 2} : botPreset(config.difficulty); }
</script>

<fieldset class="bot" class:accented={accent} style:--tone={accent?.color ?? tone.color} style:--tone-ink={accent?.ink ?? tone.ink}>
  <legend>{label}</legend>
  <label class="brain">
    <span class="row">Player</span>
    <select value={config.policy ?? ''} onchange={event => setPolicy(event.currentTarget.value)}>
      <option value="">Built-in bot</option>
      <option value="Captain">{accent ? 'Evolutionary' : 'Captain · trained bot'}</option>
      <option value={diplomacyPolicy}>{diplomacyPolicy}</option>
      {#if config.policy && !isEvolutionary(config.policy) && !policies.includes(config.policy)}
        <option value={config.policy}>{accent ? 'PPO ·' : 'Trained network:'} {config.policy}</option>
      {/if}
      {#each policies.filter(name => !isEvolutionary(name)) as name (name)}
        <option value={name}>{accent ? 'PPO ·' : 'Trained network:'} {name}</option>
      {/each}
    </select>
  </label>
  {#if config.policy === 'Captain'}
    {#if !accent}
    <p class="net">Captain uses a compact policy trained in self-play. It plans voyages and challenges other heroes in simple trial combat.</p>{/if}
  {:else if config.policy === diplomacyPolicy}
    {#if !accent}<p class="net">Favors forming alliances with palaces.</p>{/if}
  {:else if config.policy}
    {#if !accent}<p class="net">Plays the moves of the network <strong>{config.policy}</strong>. If its weights are missing, it plays as difficulty {tone.label}.</p>{/if}
  {:else}
  <label class="difficulty">
    <span class="row">Difficulty <strong class="tag">{tone.label}</strong>{#if custom}<em>custom</em>{/if}</span>
    <input type="range" min="0" max={botDifficulties.length - 1} step="1" value={config.difficulty} oninput={event => setDifficulty(event.currentTarget.value)}>
  </label>
  <details bind:open={expanded}>
    <summary>Features</summary>
    <div class="features">
    {#each botFeatures as feature (feature.key)}
      {@const level = feature.levels[config[feature.key]]}
      <label class="feature">
        <span><strong>{feature.label}</strong> {config[feature.key]}: {level.label}</span>
        <input type="range" min="0" max={feature.levels.length - 1} step="1" value={config[feature.key]} oninput={event => setFeature(feature.key, event.currentTarget.value)}>
      </label>
    {/each}
    </div>
  </details>
  {/if}
</fieldset>

<style>
  /* --editor-text, --editor-muted and --editor-fill let a dark page (the Bot lab) restyle the card. */
  .bot{min-width:0;margin:6px 0;padding:4px 12px 8px;border:2px solid var(--tone);border-left-width:8px;background:var(--editor-fill,color-mix(in srgb,var(--tone) 6%,transparent));color:var(--editor-text,#38342d)}
  legend{padding:1px 8px;background:var(--tone);color:var(--tone-ink);font-weight:bold;font-size:.9rem}
  label{display:grid;gap:0;margin:4px 0}
  span{font-size:.85rem;line-height:1.25;color:var(--editor-text,#38342d)}
  .row{display:flex;align-items:center;gap:8px}
  .tag{padding:1px 8px;background:var(--tone);color:var(--tone-ink);font-size:.75rem;text-transform:uppercase;letter-spacing:.06em}
  /* With an accent the difficulty is a plain number. */
  .accented .tag{background:none;color:var(--editor-text,#38342d);padding:0}
  em{font-size:.75rem;color:var(--editor-muted,#5c564b)}
  input[type=range]{width:100%;margin:4px 0;accent-color:var(--tone)}
  summary{cursor:pointer;font-size:.85rem;color:var(--editor-text,inherit)}
  /* Two feature columns when the editor is wide enough. */
  select{min-width:0;width:100%;padding:4px 6px;border:1px solid var(--tone);border-radius:0;background:var(--editor-fill,#fffdf2);color:var(--editor-text,#38342d);font:inherit;font-size:.85rem}
  .accented select{font-size:12px}
  .net{margin:4px 0;font-size:.85rem;line-height:1.3;color:var(--editor-text,#38342d)}
  .features{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:0 16px}
</style>
