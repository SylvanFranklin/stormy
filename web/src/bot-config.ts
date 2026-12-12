/**
 * Bot settings. A difficulty level turns on bot features step by step; each feature also has its
 * own level, so a bot can be tuned past its preset. Each feature's levels are in its module:
 * src/bot-pathing.ts, bot-cargo.ts, bot-themes.ts and bot-helen.ts.
 */
export type BotFeature = 'pathing' | 'cargo' | 'themeCards' | 'helenMemory';
/** policy: a bundled evolutionary model or the name of trained network weights (web/rl/bots or web/rl/checkpoints NAME.json) that choose the bot's moves;
 * the difficulty's features then play only what the network cannot (when its weights are missing).
 * search: ms of planning at play time per move of a network bot (rl/search.ts); 0 = the network's move alone. */
export interface BotConfig { difficulty: number; pathing: number; cargo: number; themeCards: number; helenMemory: number; policy?: string; search?: number }
/** Planning at play time for network bots, ms per move: the default for a network bot without its own setting, and the limits. */
/** default: planning when a network bot's config sets none (0, so headless games stay reproducible); the room server raises it to live (policy-bots.ts setLiveSearch). */
export const BOT_SEARCH = {min: 0, max: 2000, default: 0, live: 300};
/** Weights names: a run name, optionally with a numbered checkpoint (-u500). */
export const validPolicyName = (name: unknown): name is string => typeof name === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(name);
export const diplomacyPolicy = 'Evolutionary-Diplomacy';
export const isEvolutionary = (name?: string) => name === 'Captain' || name === diplomacyPolicy;

/** The short label of a bot: its difficulty number, or the name of its network. */
export const botLabel = (config: Partial<BotConfig> | undefined) => config?.policy ? (isEvolutionary(config.policy) ? config.policy : `net ${config.policy}`) : String(Math.min(4, Math.max(0, Math.round(config?.difficulty ?? 0))) + 1);

export interface BotFeatureInfo { key: BotFeature; label: string; levels: {label: string; implemented: boolean}[] }
export const botFeatures: BotFeatureInfo[] = [
  {key: 'pathing', label: 'Pathing', levels: [
    {label: 'Nearest unvisited palace', implemented: true},
    {label: 'Plans routes over several voyage cards', implemented: true},
    {label: 'Weighs palace rank, storms and rivals', implemented: true},
  ]},
  {key: 'cargo', label: 'Cargo management', levels: [
    {label: 'Loads whatever fits', implemented: true},
    {label: 'Keeps the most valuable gifts', implemented: true},
    {label: 'Plans stacks and sets for fame', implemented: true},
  ]},
  {key: 'themeCards', label: 'Theme cards', levels: [
    {label: 'Never plays theme cards', implemented: true},
    {label: 'Plays cards that help at once', implemented: true},
    {label: 'Times cards and answers other players', implemented: true},
  ]},
  {key: 'helenMemory', label: 'Helen memory', levels: [
    {label: 'Forgets what it saw', implemented: true},
    {label: 'Remembers Helens it looked at', implemented: true},
    {label: 'Also tracks swaps it saw happen', implemented: true},
  ]},
];
/** Each difficulty adds features to the one before it. Labels are numbers, 1 (easiest) to 5. */
/** color and ink: the difficulty's tag colors, from light green (easy) to dark navy (hard). */
export const botDifficulties: {label: string; color: string; ink: string; config: Omit<BotConfig, 'difficulty'>}[] = [
  {label: '1', color: 'var(--season-spring)', ink: '#fff3e1', config: {pathing: 0, cargo: 0, themeCards: 0, helenMemory: 0}},
  {label: '2', color: 'var(--phase-turquoise)', ink: '#fff', config: {pathing: 1, cargo: 1, themeCards: 0, helenMemory: 0}},
  {label: '3', color: 'var(--season-summer)', ink: '#171717', config: {pathing: 1, cargo: 1, themeCards: 1, helenMemory: 1}},
  {label: '4', color: 'var(--season-autumn)', ink: '#fff3e1', config: {pathing: 2, cargo: 2, themeCards: 1, helenMemory: 1}},
  {label: '5', color: 'var(--season-winter)', ink: '#fff3e1', config: {pathing: 2, cargo: 2, themeCards: 2, helenMemory: 2}},
];
export const botPreset = (difficulty: number): BotConfig => {
  const index = Math.min(botDifficulties.length - 1, Math.max(0, Math.round(difficulty) || 0));
  return {difficulty: index, ...botDifficulties[index].config};
};
export const defaultBotConfig = (): BotConfig => botPreset(0);
/** A valid config from untrusted input: unknown or out-of-range values fall back to the preset. */
export function normalizeBotConfig(value: unknown): BotConfig {
  const input = (value && typeof value === 'object' ? value : {}) as Partial<Record<keyof BotConfig, unknown>>;
  const config = botPreset(typeof input.difficulty === 'number' ? input.difficulty : 0);
  for (const feature of botFeatures) {
    const level = input[feature.key];
    if (Number.isInteger(level) && (level as number) >= 0 && (level as number) < feature.levels.length) config[feature.key] = level as number;
  }
  // A network reads what its seat saw of the Helens from full Helen memory, as in training.
  if (validPolicyName(input.policy)) {
    config.policy = input.policy; config.helenMemory = 2;
    // No setting: the bot plans BOT_SEARCH.live ms in the room server and BOT_SEARCH.default headless (policy-bots.ts).
    if (Number.isFinite(input.search)) config.search = Math.min(BOT_SEARCH.max, Math.max(BOT_SEARCH.min, Math.round(input.search as number)));
  }
  return config;
}
/** Features set above what the bot can play yet. */
export const plannedFeatures = (config: BotConfig) => botFeatures.filter(feature => !feature.levels[config[feature.key]]?.implemented);
export const BOT_DELAYS = {min: 0, max: 3000, default: 600};
export const normalizeBotDelay = (value: unknown) => Number.isFinite(value) ? Math.min(BOT_DELAYS.max, Math.max(BOT_DELAYS.min, Math.round(value as number))) : undefined;
