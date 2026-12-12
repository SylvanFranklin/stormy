import { test } from 'node:test';
import assert from 'node:assert/strict';
import experts from '../experts.json' with {type:'json'};
import hospitality from '../src/hospitality-data.json' with {type:'json'};
import { expertCard } from '../src/experts.ts';

test('each expert resolves to its hospitality card, including older tokens without a name', () => {
  for (const expert of experts) {
    const [path, card] = Object.entries(hospitality).find(([, card]) => card.expert === expert.name);
    assert.deepEqual(expertCard(expert), {path, name: card.name});
    assert.deepEqual(expertCard({kind:'expert', front:expert.front}), {path, name:card.name});
  }
  assert.equal(expertCard({kind:'gift', name:experts[0].name}), null);
  assert.equal(expertCard({kind:'expert', name:'Unknown'}), null);
});
