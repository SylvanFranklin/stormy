import type { Gift, HospitalityCard } from '../contracts.ts';
import hospitality from './hospitality-data.json' with {type:'json'};
import experts from '../experts.json' with {type:'json'};

export const expertCatalog: Gift[] = experts;
const cardsByExpert = new Map(Object.entries(hospitality as Record<string, HospitalityCard>)
  .filter(([, card]) => card.expert)
  .map(([path, card]) => [card.expert, {path, name: card.name}]));
const namesByFront = new Map(experts.map(expert => [expert.front, expert.name]));

export const expertName = (gift: Gift) => gift.name || namesByFront.get(gift.front);

/** The hospitality card that grants this expert token. */
export function expertCard(gift: Gift | null | undefined) {
  if (gift?.kind !== 'expert') return null;
  return cardsByExpert.get(gift.name) || cardsByExpert.get(namesByFront.get(gift.front)) || null;
}

export type ExpertName = 'Expert Healer' | 'Famous Singer' | 'Master Archer' | 'Chief Herald' | 'Expert Helmsman' | 'Fugitive Diviner' | 'Master Navigator';
const expertFront = (name: ExpertName) => `/experts/${name.toLowerCase().replace(' ', '-')}.webp`;
/** Expert abilities apply only while the token occupies a ship slot. */
export function hasExpert(cargo: Gift[] | null | undefined, name: ExpertName) {
  const front = expertFront(name);
  return (cargo || []).some(gift => gift.kind === 'expert' && gift.slot && (gift.name === name || gift.front === front));
}
export const hasExpertHealer = (cargo: Gift[] | null | undefined) => hasExpert(cargo, 'Expert Healer');
export const hasMasterArcher = (cargo: Gift[] | null | undefined) => hasExpert(cargo, 'Master Archer');
