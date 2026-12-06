import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOOKS } from '../src/domain/passages.ts';
import { WEBP_BOOK_IDS } from '../src/scripture.ts';

test('the offline text contains every chapter in the reader catalogue', () => {
  const text = JSON.parse(readFileSync(new URL('../assets/scripture/webp.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(text), WEBP_BOOK_IDS);
  assert.equal(WEBP_BOOK_IDS.length, BOOKS.length);
  for (const [index, book] of BOOKS.entries()) {
    const chapters = Object.keys(text[WEBP_BOOK_IDS[index]]).map(Number);
    assert.deepEqual(chapters, Array.from({ length: book.chapters }, (_, chapter) => chapter + 1), book.name);
  }
});
