import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deckContents } from '../src/deck-contents.ts';

test('deck contents list every card in each deck sorted, every season for voyage,, without excluded cards', () => {
  const catalog = {
    theme: ['/cards/theme/030-hidden.webp', '/cards/theme/001-begging-off.webp', '/cards/theme/019-doldrums.webp'],
    hospitality: ['/cards/hospitality/002-b.webp', '/cards/hospitality/001-a.webp'],
    'helen-year': ['/cards/helen-year/001-summer.webp'],
    combat: ['/cards/combat/2.webp', '/cards/combat/1.webp'],
    voyage: ['/cards/voyage/002-summer-02.webp', '/cards/voyage/001-summer-01.webp', '/cards/voyage/003-winter-01.webp'],
  };
  const contents = deckContents({excludedThemeCards: ['/cards/theme/019-doldrums.webp']}, catalog);
  assert.deepEqual(contents.theme, ['/cards/theme/001-begging-off.webp', '/cards/theme/030-hidden.webp']);
  assert.deepEqual(contents.hospitality, ['/cards/hospitality/001-a.webp', '/cards/hospitality/002-b.webp']);
  assert.deepEqual(contents.combat, ['/cards/combat/1.webp', '/cards/combat/2.webp']);
  assert.deepEqual(contents.voyage, ['/cards/voyage/001-summer-01.webp', '/cards/voyage/002-summer-02.webp', '/cards/voyage/003-winter-01.webp']);
  assert.deepEqual(catalog.combat, ['/cards/combat/2.webp', '/cards/combat/1.webp']);
});
