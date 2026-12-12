import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseVoyageCard, pathingMoves, pathingVoyageCard, cardId } from '../src/bot-pathing.ts';
import { exitNodes, gridNodeById, normalizedNode, reachableFor } from '../src/voyage.ts';
import { palaces } from '../src/palaces.ts';

const path = id => `/voyage/01-${id}.webp`;
const palaceNodes = new Set(palaces.map(palace => palace.node));
/** A voyage-stage room with one red ship at node and the given voyage cards in hand. */
function room(node, hand, extra = {}) {
  return {
    pieces: {red: normalizedNode(gridNodeById(node))}, voyages: {}, voyageInPlay: {}, storm: null,
    game: {turn: 3, phase: 'voyage', voyageStage: 'select', activePlayer: 'red', sackedPalaces: {}, alliances: {}, hiddenPalaces: {},
      players: {red: {voyageHand: hand.map(path), cargo: [], themeHand: [], visitedPalaces: []}}, ...extra},
  };
}
/** Put the chosen card in play, as the server does before the resolve stage. */
function resolve(state, chosen) {
  state.game.voyageStage = 'resolve'; state.voyages.red = cardId(chosen); state.voyageInPlay.red = chosen;
  return state;
}
const firstMove = actions => actions.find(action => action.type === 'move-ship' || action.type === 'discard-voyage');

test('pathing level 0 keeps the nearest-palace card choice', () => {
  const state = room('7,1', ['winter-1', 'winter-2', 'winter-3']);
  assert.equal(pathingVoyageCard(state, 'red', 0), chooseVoyageCard(state, 'red'));
});

test('pathing level 1 plans a palace two voyage cards away', () => {
  // From 7,1 no single card reaches a palace, but winter-1 then winter-2 does.
  const state = room('7,1', ['winter-1', 'winter-2']);
  const chosen = pathingVoyageCard(state, 'red', 1);
  resolve(state, chosen);
  const move = firstMove(pathingMoves(state, 'red', 1));
  assert.equal(move.type, 'move-ship');
  const rest = state.game.players.red.voyageHand.find(card => card !== chosen);
  state.pieces.red = normalizedNode(gridNodeById(move.node));
  const next = reachableFor({...state, voyages: {red: cardId(rest)}}, 'red');
  assert.ok(next.some(node => palaceNodes.has(node.id)), `no palace from ${move.node} with ${rest}`);
});

test('pathing level 1 sails straight to a palace the card in play reaches', () => {
  let checked = 0;
  for (const node of ['8,1', '9,2', '15,3', '16,5', '13,9', '10,10']) {
    const state = resolve(room(node, ['winter-2', 'winter-5']), path('winter-2'));
    const reach = reachableFor(state, 'red').filter(entry => palaceNodes.has(entry.id));
    if (!reach.length) continue;
    const move = firstMove(pathingMoves(state, 'red', 1));
    assert.ok(palaceNodes.has(move.node), `${node}: moved to ${move.node}`);
    checked++;
  }
  assert.ok(checked > 0, 'no start reached a palace');
});

test('pathing level 2 prefers the higher-rank palace when both are in reach', () => {
  let checked = 0;
  for (const start of ['8,1', '9,2', '15,3', '16,5', '13,9', '10,10']) {
    for (const card of ['winter-2', 'spring-2', 'summer-2', 'autumn-2']) {
      const state = resolve(room(start, [card]), path(card));
      const ranks = reachableFor(state, 'red').map(node => palaces.find(palace => palace.node === node.id)?.rank).filter(Boolean);
      if (new Set(ranks).size < 2) continue;
      const move = firstMove(pathingMoves(state, 'red', 2));
      assert.equal(palaces.find(palace => palace.node === move.node)?.rank, Math.max(...ranks), `${start} ${card}`);
      checked++;
    }
  }
  assert.ok(checked > 0, 'no start offered two palace ranks');
});

test('pathing level 2 sails off the board late in the game to double its fame', () => {
  for (const start of ['1,3', '1,4', '2,3', '2,4']) for (const card of ['winter-1', 'winter-2', 'spring-1', 'summer-1']) {
    const state = resolve(room(start, [card], {turn: 11}), path(card));
    state.game.players.red.trialFame = 20;
    if (!reachableFor(state, 'red').some(node => exitNodes.has(node.id))) continue;
    const move = firstMove(pathingMoves(state, 'red', 2));
    assert.ok(exitNodes.has(move.node), `${start} ${card}: moved to ${move.node}`);
    // Level 1 never sails off the board.
    assert.ok(!exitNodes.has(firstMove(pathingMoves(state, 'red', 1)).node));
    return;
  }
  assert.fail('no start reached an exit');
});

test('pathing plans are deterministic', () => {
  const a = room('7,1', ['winter-1', 'winter-2', 'winter-3']), b = room('7,1', ['winter-1', 'winter-2', 'winter-3']);
  assert.equal(pathingVoyageCard(a, 'red', 2), pathingVoyageCard(b, 'red', 2));
});
