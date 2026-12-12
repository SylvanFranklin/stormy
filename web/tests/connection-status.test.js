import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectionClose } from '../src/connection-status.ts';

test('a displaced tab stops retrying while temporary disconnects reconnect', () => {
  assert.deepEqual(connectionClose({code: 1000, reason: 'Reconnected'}), {
    status: 'This game was opened in another tab. Reload to play here.', retry: false,
  });
  assert.equal(connectionClose({code: 1006, reason: ''}).retry, true);
  assert.deepEqual(connectionClose({code: 1008, reason: 'Room not found'}), {
    status: 'Room not found', retry: false,
  });
});
