// Players resolving their own storm keep their controls; everyone else can watch
// the first ship currently loading damage, in the group's established order.
export function watchedDamagePlayer(room: any, color: string): string | null {
  if (!room.lobby || room.lobby.solo || !room.game) return null;
  const { stormGroup: group, stormEncounter: encounter, activePlayer } = room.game;
  if (group && !group.intercept && !group.leviathan) {
    const own = group.players?.[color];
    if (own && !['waiting', 'dropped', 'wrecked'].includes(own.stage)) return null;
    return group.order?.find((player: string) => ['cargo', 'shipwreck'].includes(group.players?.[player]?.stage)) || null;
  }
  return activePlayer !== color && ['cargo', 'shipwreck'].includes(encounter?.stage) ? activePlayer : null;
}
