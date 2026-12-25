import test from 'node:test';
import assert from 'node:assert/strict';
import { strikeQuality } from '../src/coach.js';

test('a clean strike rates 1 and a twisted one 0, whichever way it twists', () => {
  assert.equal(strikeQuality({ face: 0, path: 0 }), 1);
  assert.equal(strikeQuality({ face: 3, path: 3 }), 1);
  assert.equal(strikeQuality({ face: 5, path: 0 }), strikeQuality({ face: -5, path: 0 }));
  assert.equal(strikeQuality({ face: -15, path: 2 }), 0);
});
