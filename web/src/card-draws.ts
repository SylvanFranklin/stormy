import type { RoomView } from '../contracts.ts';

export interface DrawnCard { kind: 'voyage' | 'theme'; card: string }
// Compare authoritative snapshots, not the first snapshot received on a connection.
export function findDrawnCards(previous: Partial<RoomView> | null | undefined, next: Partial<RoomView> | null | undefined, player: string): DrawnCard[] {
  if (!previous?.game || !next?.game) return [];
  const oldGame=previous.game, newGame=next.game;
  const newVoyage=newGame.phase === 'voyage' && (oldGame.phase !== 'voyage' || oldGame.turn !== newGame.turn || oldGame.activePlayer !== newGame.activePlayer);
  return (['voyage','theme'] as const).flatMap(kind => {
    const before=kind === 'voyage' && newVoyage ? [] : [...(oldGame.players?.[player]?.[`${kind}Hand`] || [])];
    return (newGame.players?.[player]?.[`${kind}Hand`] || []).flatMap(card => {
      const index=before.indexOf(card);
      if (index < 0) return [{kind,card}];
      before.splice(index,1);
      return [];
    });
  });
}
