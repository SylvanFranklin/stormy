// Only seed credentials from the isolated copy. Never send a live room's
// original seat tokens to the screenshot browser or an external URL.
import { randomBytes } from 'node:crypto';

export function fixtureSeat(room, color) {
  const {seats, solo, demo} = room.lobby;
  for (const seat of seats) seat.token = randomBytes(24).toString('base64url');
  const player = solo || demo ? seats[0] : seats.find(s => s.color === color) ?? seats[0];
  return {token:player.token, color:player.color};
}

export async function seedSeats(context, seats, base) {
  await context.addInitScript(({seats, origin}) => {
    if (location.origin !== origin) return;
    for (const [id, {token}] of seats) localStorage.setItem('stormy-seat:' + id, JSON.stringify({token, time:Date.now()}));
  }, {seats, origin:new URL(base).origin});
}
