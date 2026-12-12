import test from 'node:test';
import assert from 'node:assert/strict';
import palaces from '../src/palaces.json' with { type: 'json' };
import placements from '../src/palace-visitors.json' with { type: 'json' };

test('every palace has a land placement for visited cubes', () => {
  assert.deepEqual(Object.keys(placements).sort(), palaces.map(palace => palace.id).sort());
  for (const {angle, distance} of Object.values(placements)) {
    assert.ok(angle >= -180 && angle < 180);
    assert.ok(distance > 0);
  }
});
