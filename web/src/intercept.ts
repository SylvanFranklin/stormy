import type { InterceptLocation, Palace, PlayerColor, RoomState } from '../contracts.ts';
import { palaces, palaceGeography, isActiveAlly, isSacked, occupiedByOther } from './palaces.ts';
import { seaIntersectsCircle } from './sea-geometry.ts';
import { nearestGridNode } from './voyage.ts';
import { seaDataForNode } from './sea-data.ts';
import { atStartSite, boardSize } from './board-sites.ts';
import { turnOrder } from './game-state.ts';

export const pirateHideouts: InterceptLocation[] = [
  {id:'pirate-issikos',name:'Eastern pirate hideout',x:1454,y:300,seas:['issikon-pelagos','pelagos-tyron'],rank:0},
  {id:'pirate-libykon',name:'Western pirate hideout',x:450,y:977,seas:['libykon-pelagos','aigyption-pelagos'],rank:0},
];

export function interceptLocations(room: RoomState | null | undefined, attacker: string, target: string): (Palace | InterceptLocation)[] {
  const game=room?.game, player=game?.players?.[target], position=room?.pieces?.[target];
  if (!player || target===attacker || player.shipwrecked || player.encounterPalace || !position || atStartSite(position)) return [];
  const node=nearestGridNode(position);
  if (!node || node.palace || !seaDataForNode(node.id)?.sea) return [];
  const adjacent=(seas: string[])=>seas.some(sea=>seaIntersectsCircle(position,sea));
  const allies=palaces.filter(palace=>{
    const namedSite=['tyre','awarna'].includes(palace.id) && !isSacked(game,palace.id);
    return (isActiveAlly(game,palace.id,attacker) || namedSite) && !occupiedByOther(room,palace,target) && adjacent(palaceGeography[palace.id]?.seas || []);
  });
  const pirates=pirateHideouts.filter(pirate=>adjacent(pirate.seas));
  return [...allies,...pirates];
}
/** The selected intercepting location can receive gifts only when it is the player's ally. */
export function interceptAllyPalace(game: RoomState['game'], encounter: {interceptLocationId?: string; modifier?: {label: string}} | null | undefined, attacker: string) {
  const palace=palaces.find(site => encounter?.interceptLocationId ? site.id===encounter.interceptLocationId : site.name===encounter?.modifier?.label);
  return palace && isActiveAlly(game,palace.id,attacker) ? palace : null;
}
export function interceptTargets(room: RoomState | null | undefined, attacker: string): PlayerColor[] {
  return turnOrder(room?.game).filter(color=>interceptLocations(room,attacker,color).length);
}

// Keep the tracer available throughout resolution and after reconnecting.
export function interceptLink(room: Pick<RoomState, 'game' | 'pieces'> | null | undefined) {
  const group=room?.game?.stormGroup;
  if (!group?.intercept) return null;
  const target=group.order[0], encounter=group.players[target], position=room?.pieces?.[target];
  const source=[...palaces,...pirateHideouts].find(site=>encounter?.interceptLocationId ? site.id===encounter.interceptLocationId : site.name===encounter?.modifier?.label);
  if (!source || !position) return null;
  return {source, destination:{x:position.x*boardSize.width,y:position.y*boardSize.height}, color:group.activePlayer, target};
}

/** Hideouts and the pirate cities of Tyre and Awarna make a Pirate Intercept, which Pirate Ally can cancel. */
export const isPirateIntercept = (id: string | null | undefined) => !!id && (id.startsWith('pirate-') || id === 'tyre' || id === 'awarna');
/** Describe the source even for encounters saved before location IDs were recorded. */
export function interceptSourceLabel(encounter: {interceptLocationId?: string; modifier?: {label: string}} | null | undefined, attackerName?: string | null) {
  const id = encounter?.interceptLocationId;
  const label = encounter?.modifier?.label || '';
  if (isPirateIntercept(id) || /pirate/i.test(label) || /^(tyre|awarna)$/i.test(label)) return 'Intercepted by pirates';
  return attackerName ? `Intercepted by ${attackerName}’s ally` : 'Intercepted by an ally';
}
