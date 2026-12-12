import type { Gift, RoomState, TokenSelection } from '../contracts.ts';
import { teukrosPayments, type TokenOption } from './news-from-teukros.ts';
import { canPlaceCargo, giftSlots } from './ship-slots.ts';

// Plan without changing the room, so invalid or stale selections cost nothing.
export function planSeaPeoplesRaid(room: RoomState, color: string, selections: unknown): (TokenOption & {slot: string})[] | null {
  if (!Array.isArray(selections) || !selections.length || selections.length > 7) return null;
  const cargo=room?.game?.players?.[color]?.cargo;
  if (!cargo) return null;
  const options=teukrosPayments(room,color).filter(option=>option.source==='ally');
  const used=new Set<string>(), simulated: Gift[]=[...cargo], plan: (TokenOption & {slot: string})[]=[];
  for (const ref of selections as TokenSelection[]) {
    if (!ref || typeof ref.rootId!=='string' || typeof ref.partId!=='string') return null;
    const key=JSON.stringify([ref.rootId,ref.partId]);
    const option=options.find(item=>item.rootId===ref.rootId && item.partId===ref.partId);
    if (!option || used.has(key)) return null;
    const token={...option.gift,id:`raid-plan-${plan.length}`};
    const slot=giftSlots.find(slot=>!simulated.some(gift=>gift.slot===slot.id) && canPlaceCargo(simulated,token,slot.id));
    if (!slot) return null;
    used.add(key); simulated.push({...token,slot:slot.id}); plan.push({...option,slot:slot.id});
  }
  return plan;
}
