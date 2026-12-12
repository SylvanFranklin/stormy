import {test} from 'node:test';
import assert from 'node:assert/strict';
import {boardSize} from '../src/board-sites.ts';
import {palaces} from '../src/palaces.ts';
import {palaceCloseupBounds, visiblePalaceMarker} from '../src/palace-closeup.ts';

test('markers partially crossing a closeup edge are retained', () => {
  const bounds=palaceCloseupBounds(palaces[0]), radius=boardSize.width*.02;
  assert.equal(visiblePalaceMarker({x:bounds.x-radius+0.01,y:bounds.y},bounds),true);
  assert.equal(visiblePalaceMarker({x:bounds.x-radius-0.01,y:bounds.y},bounds),false);
});
