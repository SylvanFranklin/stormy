import test from 'node:test';
import assert from 'node:assert/strict';
import { nextEncounterPlayer, encounterHandoffPlayer } from '../src/game-state.ts';
import { nextTurn } from '../src/turn-game.ts';

const makeGame = () => ({
  turn: 3, phase:'end', roundPhase:'encounter', activePlayer:'yellow',
  playerOrder:['yellow','red','blue'], palaceArrivals:[{player:'red'},{player:'yellow'}],
  players:{yellow:{cargo:[],themeHand:[],voyageHand:[]},red:{cargo:[],themeHand:[],voyageHand:[]},blue:{cargo:[],themeHand:[],voyageHand:[],shipwrecked:true}},
  helens:[],
});

test('encounter handoff uses arrival order and skips shipwrecked heroes', () => {
  const game=makeGame();
  assert.equal(nextEncounterPlayer(game), undefined);
  assert.equal(encounterHandoffPlayer(game), 'red');
  game.activePlayer='red';
  assert.equal(nextEncounterPlayer(game), 'yellow');
  assert.equal(encounterHandoffPlayer(game), 'yellow');
  game.activePlayer='yellow'; game.turn=12;
  assert.equal(encounterHandoffPlayer(game), undefined);
});

test('next turn starts with the hero named by the encounter handoff', () => {
  const game=makeGame();
  const room={game, disableHelens:true, disableTrade:true, decks:{theme:{draw:[],discard:[]}, 'voyage-winter':{draw:[],discard:[]}, 'voyage-spring':{draw:[],discard:[]}, 'voyage-summer':{draw:[],discard:[]}, 'voyage-autumn':{draw:[],discard:[]}}, pieces:{}, voyages:{}, voyageInPlay:{}};
  const expected=encounterHandoffPlayer(game);
  assert.equal(nextTurn(room), true);
  assert.equal(game.activePlayer, expected);
});
