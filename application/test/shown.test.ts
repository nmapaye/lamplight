import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashText } from '../src/domain/hash.ts';
import { forgetShown, hasPlayed, lastShown, nextMove, recordPlayed, recordShown } from '../src/domain/shown.ts';

test('a ring or bar draws in the first time, also when it’s already complete', () => {
  assert.deepEqual(nextMove(undefined, { value: 1, mine: true }), { kind: 'draw', first: true, dot: true, swell: false });
  assert.equal(nextMove(undefined, { value: 0, mine: false }).kind, 'draw');
});

test('it then stays still until its value changes', () => {
  const full = { value: 1, mine: true };
  assert.equal(nextMove(full, { ...full }).kind, 'still');
  assert.deepEqual(nextMove({ value: 0.5, mine: true }, full), { kind: 'draw', first: false, dot: false, swell: true });
  assert.deepEqual(nextMove({ value: 0.5, mine: false }, { value: 0.75, mine: true }), { kind: 'draw', first: false, dot: true, swell: false });
});

test('what was shown outlasts the screens, and goes when you sign out', () => {
  recordShown('bar:g', { value: 1, mine: true });
  recordPlayed('members:g');
  assert.deepEqual(lastShown('bar:g'), { value: 1, mine: true });
  assert.equal(hasPlayed('members:g'), true);
  forgetShown();
  assert.equal(lastShown('bar:g'), undefined);
  assert.equal(hasPlayed('members:g'), false);
});

test('small copies of different photos get different names', () => {
  const names = new Set(Array.from({ length: 5000 }, (_, i) => hashText(`groups/g/checkins/me_2026-12-17@${i}/3/0`)));
  assert.equal(names.size, 5000);
  assert.match([...names][0], /^[a-z0-9]+$/);
});
