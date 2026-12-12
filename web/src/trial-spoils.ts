import type { Gift, PlayerColor, Room } from '../contracts.ts';
import { playerFame, trialFameStake, tokenCount, type FameGame } from './fame.ts';
import { canPlaceCargo, isShipBound, loadingOrder } from './ship-slots.ts';

export { startingFameTokens, trialFameStake, maxFameTokens } from './fame.ts';
/** The fame tokens a hero holds, named by the color of the hero they first belonged to. */
export const fameTokens = (game: FameGame, color: PlayerColor): PlayerColor[] =>
  game?.players?.[color]?.fameTokens ?? Array(tokenCount(game, color)).fill(color);
/** Loaded gifts the winner may take: damage, Rats and experts stay with the loser's ship. */
export const spoilGifts = (cargo: Gift[] = []) => cargo.filter(gift => gift.slot && !isShipBound(gift) && gift.kind !== 'expert');
/** The space a taken gift loads into on the winner's ship, weight-specific spaces first. */
export const spoilSlot = (cargo: Gift[] = [], gift: Gift) => loadingOrder().find(slot => canPlaceCargo(cargo, gift, slot.id))?.id ?? null;

type SpoilsGame = { players: Record<string, { cargo?: Gift[] } | undefined>; helens?: { id: string; owner?: PlayerColor }[] };
/** What the winner can still take: each gift with the space it would load into, and the loser's Helen if the winner's Helen space is free. */
export function trialSpoils(game: SpoilsGame, winner: PlayerColor, loser: PlayerColor) {
  const winnerCargo = game.players[winner]?.cargo || [];
  return {
    gifts: spoilGifts(game.players[loser]?.cargo).map(gift => ({ gift, slot: spoilSlot(winnerCargo, gift) })),
    helens: (game.helens || []).filter(token => token.owner === loser),
    helenSpace: !(game.helens || []).some(token => token.owner === winner),
  };
}
export function hasTrialSpoils(game: SpoilsGame, winner: PlayerColor, loser: PlayerColor) {
  const spoils = trialSpoils(game, winner, loser);
  return spoils.gifts.some(entry => entry.slot) || spoils.helenSpace && spoils.helens.length > 0;
}

/** Move one fame token, preserving its original color for scoring. A hero with no tokens gives nothing. */
export function giveFameToken(game: Room['game'], from: PlayerColor, to: PlayerColor): boolean {
  const giver = game?.players[from], taker = game?.players[to];
  const kept = [...fameTokens(game, from)], given = kept.pop();
  if (!giver || !taker || !given) return false;
  taker.fameTokens = [...fameTokens(game, to), given]; giver.fameTokens = kept;
  taker.trialFame = (taker.trialFame || 0) + trialFameStake; giver.trialFame = (giver.trialFame || 0) - trialFameStake;
  return true;
}

/** Once a duel ends, move one fame token from loser to winner and record both totals and token rows for the victory screen. A loser with no tokens left gives nothing. */
export function settleTrialFame(room: Room, players: PlayerColor[] | undefined = room.game?.trialMeeting?.players) {
  const trial = room.trialCombat;
  if (!trial?.outcome || trial.fame || !players || !room.game) return;
  const before = players.map(color => playerFame(room, color));
  if (trial.winner === 0 || trial.winner === 1) giveFameToken(room.game, players[1 - trial.winner], players[trial.winner]);
  trial.fame = { before, after: players.map(color => playerFame(room, color)) };
  trial.tokens = players.map(color => fameTokens(room.game, color));
}

/** Load one of the giver's gifts into a free space on the taker's ship, or (for spoils) move the giver's Helen across. */
function moveSpoil(room: Room, taker: PlayerColor, giver: PlayerColor, id: string, helens: boolean) {
  const game = room.game, spoils = trialSpoils(game, taker, giver);
  const entry = spoils.gifts.find(item => item.gift.id === id);
  if (entry) {
    if (!entry.slot) return false;
    const from = game.players[giver].cargo;
    from.splice(from.indexOf(entry.gift), 1);
    game.players[taker].cargo.push({ ...entry.gift, slot: entry.slot });
    return true;
  }
  const helen = helens && spoils.helens.find(token => token.id === id);
  if (!helen || !spoils.helenSpace) return false;
  helen.owner = taker;
  return true;
}
/** The winner takes one of the loser's gifts or their Helen. */
export function takeTrialSpoil(room: Room, id: string) {
  const meeting = room.game.trialMeeting;
  if (meeting?.stage !== 'spoils' || !meeting.winner) return false;
  return moveSpoil(room, meeting.winner, meeting.players.find(color => color !== meeting.winner)!, id, true);
}
const opponent = (players: PlayerColor[], color: PlayerColor) => players.find(other => other !== color)!;
/** After Compare Lineage, each combatant may take one gift; those with nothing to take are already done. */
export function startLineage(room: Room) {
  const game = room.game, meeting = game.trialMeeting;
  if (!meeting) return;
  meeting.stage = 'lineage';
  meeting.lineageDone = meeting.players.filter(color => !trialSpoils(game, color, opponent(meeting.players, color)).gifts.some(entry => entry.slot));
}
export function takeLineageGift(room: Room, taker: PlayerColor, id: string) {
  const meeting = room.game.trialMeeting;
  if (meeting?.stage !== 'lineage' || !meeting.players.includes(taker) || meeting.lineageDone?.includes(taker)) return false;
  if (!moveSpoil(room, taker, opponent(meeting.players, taker), id, false)) return false;
  (meeting.lineageDone ??= []).push(taker);
  return true;
}
