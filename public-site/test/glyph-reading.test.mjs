import test from 'node:test';
import assert from 'node:assert/strict';
import {readingFade, backgroundGray} from '../src/glyph-reading.js';

test('the pointer clears a solid disc with a soft, symmetric edge', () => {
  assert.equal(readingFade(0, 0, 100), 1);
  assert.equal(readingFade(60, -80, 100), 1);
  assert.equal(readingFade(0, 125, 100), .5);
  assert.equal(readingFade(-125, 0, 100), .5);
  assert.equal(readingFade(150, 0, 100), 0);
  assert.equal(readingFade(300, 0, 100), 0);
});

test('moving away restores the current shadow immediately in both themes', () => {
  for (const [base, paper, darkest] of [[238, 255, 96], [30, 20, 0]]) {
    assert.equal(backgroundGray(base, 0, 0), base);
    for (const shadow of [0, 100, 255]) {
      assert.equal(backgroundGray(base, shadow, readingFade(10, 0, 100)), paper);
      const original = backgroundGray(base, shadow, 0);
      const edge = backgroundGray(base, shadow, readingFade(125, 0, 100));
      assert.ok(Math.abs(edge - paper) < Math.abs(original - paper));
    }
    assert.equal(backgroundGray(base, 255, readingFade(350, 0, 100)), darkest);
  }
});
