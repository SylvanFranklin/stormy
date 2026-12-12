import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptedCompression, staticCache } from '../src/static-cache.ts';

test('only fingerprinted application bundles receive immutable caching', () => {
  assert.equal(staticCache('/assets/App-Ab12_C-d.js', 100, 1234).cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(staticCache('/assets/index-Ab12_C-d.js', 100, 1234).cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(staticCache('/assets/index-Ab12_C-d.css', 100, 1234).cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(staticCache('/assets/board-Ab12_C-.webp', 100, 1234).cacheControl, 'public, max-age=31536000, immutable');
  for (const path of ['/', '/assets/board.png', '/cards/theme/001-card.webp', '/assets/index.js']) {
    assert.equal(staticCache(path, 100, 1234).cacheControl, 'no-cache');
  }
});

test('revalidation recognizes matching weak tags and rejects changed files', () => {
  const first = staticCache('/assets/board.png', 100, 1234);
  assert.ok(staticCache('/assets/board.png', 100, 1234, first.etag).matches);
  assert.ok(staticCache('/assets/board.png', 100, 1234, `"other", ${first.etag}`).matches);
  assert.ok(staticCache('/assets/board.png', 100, 1234, '*').matches);
  assert.equal(staticCache('/assets/board.png', 101, 1234, first.etag).matches, false);
  assert.equal(staticCache('/assets/board.png', 100, 1235, first.etag).matches, false);
  assert.equal(staticCache('/assets/board.png', 100, 1234, first.etag, 'br').matches, false);
});


test('compression negotiation respects quality, exclusions, and wildcard', () => {
  assert.deepEqual(acceptedCompression(), []);
  assert.deepEqual(acceptedCompression('gzip, br'), ['br', 'gzip']);
  assert.deepEqual(acceptedCompression('gzip;q=1, br;q=0.4'), ['gzip', 'br']);
  assert.deepEqual(acceptedCompression('br;q=0, *;q=1'), ['gzip']);
  assert.deepEqual(acceptedCompression('br;q=invalid, gzip;q=0'), []);
});
