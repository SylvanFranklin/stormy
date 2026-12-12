// A browser remembers one seat per room. Separate tabs can still join the
// same lobby for local testing without overwriting each other's active seat.
const prefix = 'stormy-seat:';
function read(room: string) {
  try {
    const value = JSON.parse(localStorage.getItem(prefix + room) || 'null');
    if (typeof value?.token === 'string') return {token:value.token as string, time:Number(value.time) || 0};
  } catch { /* Storage can be unavailable, or cleared between reads. */ }
}

export function tabSeat(room: string) {
  try { return sessionStorage.getItem(`${window.name}:${room}`); } catch { return null; }
}

export function savedSeat(room: string) {
  return tabSeat(room) || read(room)?.token;
}

export function rememberSeat(room: string, token: string) {
  try { sessionStorage.setItem(`${window.name}:${room}`, token); } catch { /* Try persistent storage too. */ }
  try {
    const saved = read(room);
    if (!saved || saved.token === token) localStorage.setItem(prefix + room, JSON.stringify({token, time:Date.now()}));
  } catch { /* A tab can still play without persistent storage. */ }
}

export function forgetSeat(room: string) {
  try { sessionStorage.removeItem(`${window.name}:${room}`); } catch {}
  try { localStorage.removeItem(prefix + room); } catch {}
}

export function rememberedSeats() {
  const rooms = new Set<string>();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) rooms.add(key.slice(prefix.length));
  } catch {}
  // Include tokens issued before persistent saves, but only for this tab.
  const tab = window.name + ':';
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(tab)) rooms.add(key.slice(tab.length));
  } catch {}
  const seats = [];
  for (const room of rooms) {
    const saved = read(room), token = tabSeat(room) || saved?.token;
    if (token) seats.push({room, token, time:saved?.time || 0});
  }
  return seats.sort((a,b) => b.time - a.time).map(({room, token}) => ({room, token}));
}
