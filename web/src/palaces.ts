import type { Game, Palace, PlayerColor, RoomState } from '../contracts.ts';
import palaceData from './palaces.json' with { type: 'json' };
import grid from './board-grid.json' with { type: 'json' };
import { occupies } from './board-sites.ts';
import { seaDataForNode } from './sea-data.ts';

export const palaces: Palace[] = palaceData;
const byId = new Map(palaces.map(palace => [palace.id, palace]));
const palaceNodes = new Map(grid.nodes.filter(node => node.palace).map(node => [node.id, node]));
export const palaceById = (id: string | null | undefined): Palace | undefined => id == null ? undefined : byId.get(id);
export const palaceName = (id: string | null | undefined) => palaceById(id)?.name;

/** A sweep can reach a palace through a directly connected sea circle. */
export function palaceConnectedToSea(palace: Palace, sea: string | null) {
  // Kourion's border circle lies in Aigyption Pelagos but does not provide a sweep route to the palace.
  if (palace.id === 'kourion' && sea === 'aigyption-pelagos') return false;
  return !!sea && palace.id !== 'thebes' && grid.edges.some(([a,b]) => {
    const neighbor = a === palace.node ? b : b === palace.node ? a : null;
    return !!neighbor && !palaceNodes.has(neighbor) && seaDataForNode(neighbor)?.sea === sea;
  });
}

// Palace markers can overlap coastlines, so their geography is explicit.
// Inland palaces have no coastal sea.
export interface PalaceGeography { land: string; seas: string[] }
export const palaceGeography: Record<string, PalaceGeography> = {
  'house-of-mopsos': { land: 'hatti', seas: ['issikon-pelagos'] },
  nerabos: { land: 'syria', seas: [] },
  ura: { land: 'hatti', seas: ['issikon-pelagos'] },
  awarna: { land: 'lukka', seas: ['lykion-pelagos'] },
  ugarit: { land: 'syria', seas: ['pelagos-tyron'] },
  lapethos: { land: 'cyprus-north', seas: ['issikon-pelagos'] },
  enkomi: { land: 'cyprus-north', seas: ['issikon-pelagos'] },
  byblos: { land: 'phoenicia', seas: ['pelagos-tyron'] },
  kition: { land: 'cyprus-south', seas: ['pelagos-tyron'] },
  paphos: { land: 'cyprus-south', seas: ['aigyption-pelagos'] },
  kourion: { land: 'cyprus-south', seas: ['pelagos-tyron'] },
  sidon: { land: 'phoenicia', seas: ['pelagos-tyron'] },
  tyre: { land: 'phoenicia', seas: ['pelagos-tyron'] },
  ashdod: { land: 'philistia', seas: ['pelagos-tyron'] },
  libya: { land: 'libya', seas: ['libykon-pelagos'] },
  askalon: { land: 'philistia', seas: ['aigyption-pelagos'] },
  kanopos: { land: 'egypt', seas: ['aigyption-pelagos'] },
  thebes: { land: 'egypt', seas: [] },
  pelusium: { land: 'egypt', seas: ['aigyption-pelagos'] },
};
export const palaceLand = (id: string | null | undefined) => id == null ? undefined : palaceGeography[id]?.land;
/** A land region, with both Cyprus halves as one region when the host setting is on. */
export const landRegion = (land: string | undefined, game?: {cyprusOneRegion?: boolean} | null) =>
  game?.cyprusOneRegion && land?.startsWith('cyprus-') ? 'cyprus' : land;

type PalaceStatuses = Pick<Game, 'alliances' | 'sackedPalaces' | 'hiddenPalaces'> | null | undefined;
export const isSacked = (game: PalaceStatuses, id: string | undefined) => !!game?.sackedPalaces?.[id]?.length;
export const isAllied = (game: PalaceStatuses, id: string | undefined) => !!game?.alliances?.[id]?.length;
export const isAlliedWith = (game: PalaceStatuses, id: string | undefined, color: string) => !!game?.alliances?.[id]?.includes(color as PlayerColor);
/** An ally that can still trade: allied with the color and not sacked. */
export const isActiveAlly = (game: PalaceStatuses, id: string | undefined, color: string) => isAlliedWith(game, id, color) && !isSacked(game, id);
/** Sacked palaces, and palaces Hidden by another hero, cannot be entered. */
export function isClosedTo(game: PalaceStatuses, id: string | undefined, color: string | null) {
  const hidden = game?.hiddenPalaces?.[id];
  return isSacked(game, id) || (!!hidden?.some(owner => owner !== color));
}
/** Whether a different ship is already at this palace. */
export function occupiedByOther(room: Pick<RoomState, 'pieces'>, palace: Palace, color: string) {
  const node = palaceNodes.get(palace.node);
  for (const other in room.pieces) {
    if (other === color) continue;
    const pos=room.pieces[other];
    if (occupies(pos,palace) || node && occupies(pos,node)) return true;
  }
  return false;
}
/** Storms and the Sea God do not carry a hero back to the palace of their last arrival while another palace is open to them (open). */
export function notLastPalace(room: RoomState, palace: Palace, open: (p: Palace) => boolean) {
  const last=room.game?.players?.[room.game.activePlayer]?.lastPalace;
  return palace.id!==last || !palaces.some(p=>p.id!==last && p.id!=='thebes' && open(p));
}
/** The active ship may be carried here: open to its hero and not occupied by another ship. */
export function openToActiveShip(room: RoomState, palace: Palace) {
  const active=room.game.activePlayer;
  return !isClosedTo(room.game, palace.id, active) && !occupiedByOther(room, palace, active);
}
/** Sea God requires a destination. If only the previous port remains it is eligible again.
 * In a shared storm, the ship playing the card may differ from the turn's active hero. */
export function hasSeaGodDestination(room: RoomState, color: PlayerColor) {
  return palaces.some(p => p.id !== 'thebes' && !isClosedTo(room.game,p.id,color) && !occupiedByOther(room,p,color));
}
