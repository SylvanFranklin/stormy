/** Decide whether a closed connection should retry automatically. */
export function connectionClose(event: { code: number; reason: string }) {
  if (event.code === 1000 && event.reason === 'Reconnected') {
    return { status: 'This game was opened in another tab. Reload to play here.', retry: false };
  }
  if (event.code === 1008) return { status: event.reason || 'Unable to join this game', retry: false };
  return { status: 'Reconnecting…', retry: true };
}
