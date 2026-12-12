import type { Gift, RoomState } from '../contracts.ts';
import { isPalaceSoldier } from './palace-gifts.ts';
import { giftsFromAdjacentAllies } from './neighboring-allies.ts';
import { palaceName } from './palaces.ts';
import { giftComponents } from './gift-stacks.ts';

/** One physical token offered for payment, identified even inside a stack. */
export interface TokenOption { source: 'ship' | 'ally'; rootId: string; partId: string; name: string | undefined; gift: Gift }
type TokenRoot = Pick<TokenOption, 'source' | 'rootId' | 'name' | 'gift'>;
/** Stack roots at adjacent allied palaces. */
export function allyGiftRoots(room: RoomState | null | undefined, color: string): TokenRoot[] {
  return giftsFromAdjacentAllies(room,color).map(({id:rootId, gift, palaceId})=>({rootId,gift,source:'ally',name:palaceName(palaceId)}));
}
export function tokenOptions(entries: TokenRoot[], accept: (part: Gift) => unknown): TokenOption[] {
  return entries.flatMap(entry=>giftComponents(entry.gift).filter(part=>accept(part)).map(part=>({source:entry.source,rootId:entry.rootId,partId:part.id ?? entry.rootId,name:entry.name,gift:part})));
}
// Each option identifies one physical Sea Peoples token.
export function teukrosPayments(room: RoomState | null | undefined, color: string) {
  const player=room?.game?.players?.[color];
  if (!player) return [];
  const ship: TokenRoot[]=(player.cargo || []).filter(gift=>gift.slot).map(gift=>({rootId:gift.id, gift, source:'ship', name:'Your ship'}));
  return tokenOptions([...ship, ...allyGiftRoots(room,color)], isPalaceSoldier);
}
