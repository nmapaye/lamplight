import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase/firestore';
import { readPassage, toCheckIn } from '../src/backend/checkins.ts';
import { formatPassages } from '../src/domain/passages.ts';
import { chaptersOf } from '../src/domain/reading.ts';

test('a stored check-in keeps only well-formed passages', () => {
  const c = toCheckIn('u_2026-12-14', {
    uid: 'u',
    day: '2026-12-14',
    passages: [
      { book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } },
      { from: 1, to: 2 },
      { book: 7, from: 1, to: 1 },
      { book: 'Hezekiah', from: 1, to: 1 },
      { book: 'Genesis', from: 0, to: 1 },
      { book: 'Genesis', from: 1.5, to: 2 },
      { book: 'Genesis', from: '1', to: 2 },
      { book: 'Psalms', from: 23, to: 23, verses: 'all' },
      { book: 'Psalms', from: 23, to: 23, verses: { from: 1 } },
      null,
      'Genesis 1',
      42,
      { book: 'Psalms', from: 23, to: 23, verses: null },
      { book: 'Genesis', from: 50, to: 49 },
    ],
  });
  assert.deepEqual(c.passages, [
    { book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } },
    { book: 'Psalms', from: 23, to: 23 },
    { book: 'Genesis', from: 49, to: 50 },
  ]);
  assert.equal(formatPassages(c.passages), 'John 3:16–21, Psalms 23, Genesis 49–50');
  assert.equal(chaptersOf(c.passages).length, 4);
});

test('stored passages: not a list, the first build’s single passage, and at most six', () => {
  assert.deepEqual(toCheckIn('a', { passages: 'John 3' }).passages, []);
  assert.deepEqual(toCheckIn('a', { passages: { 0: { book: 'John', from: 3, to: 3 } } }).passages, []);
  assert.deepEqual(toCheckIn('a', { passage: { book: 'Mark', from: 1, to: 1 } }).passages, [{ book: 'Mark', from: 1, to: 1 }]);
  assert.deepEqual(toCheckIn('a', { passage: 'Mark 1' }).passages, []);
  const many = Array.from({ length: 9 }, (_, i) => ({ book: 'Acts', from: i + 1, to: i + 1 }));
  assert.equal(toCheckIn('a', { passages: many }).passages.length, 6);
});

test('a stored passage is put in the app’s form', () => {
  assert.deepEqual(readPassage({ book: ' john ', from: 1, to: 1 }), { book: 'John', from: 1, to: 1 });
  assert.deepEqual(readPassage({ book: 'Jude', from: 1, to: 9 }), { book: 'Jude', from: 1, to: 1 });
  assert.deepEqual(readPassage({ book: 'John', from: 3, to: 3, verses: { from: 1, to: 999 } }), { book: 'John', from: 3, to: 3 });
  assert.equal(readPassage({ book: 'John', from: 3, to: 3, verses: { from: -1, to: 2 } }), null);
  assert.equal(readPassage(undefined), null);
});

test('a stored check-in’s time is a timestamp or nothing', () => {
  assert.equal(toCheckIn('a', { createdAt: 'tomorrow' }).createdAt, null);
  assert.equal(toCheckIn('a', { createdAt: 5 }).createdAt, null);
  assert.equal(toCheckIn('a', {}).createdAt, null);
  assert.equal(toCheckIn('a', { createdAt: Timestamp.fromMillis(5) }).createdAt?.toMillis(), 5);
});
