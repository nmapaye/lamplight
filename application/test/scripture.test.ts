import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BOOKS } from '../src/domain/passages.ts';
import { SCRIPTURE_EDITIONS, WEBP_BOOK_IDS } from '../src/scripture.ts';

for (const edition of Object.keys(SCRIPTURE_EDITIONS)) {
  test(`${edition} contains every chapter in the offline reader catalogue`, () => {
    const text = JSON.parse(readFileSync(new URL(`../assets/scripture/${edition}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(new Set(Object.keys(text)), new Set(WEBP_BOOK_IDS));
    assert.equal(WEBP_BOOK_IDS.length, BOOKS.length);
    for (const [index, book] of BOOKS.entries()) {
      const chapters = Object.keys(text[WEBP_BOOK_IDS[index]]).map(Number);
      assert.deepEqual(chapters, Array.from({ length: book.chapters }, (_, chapter) => chapter + 1), book.name);
    }
  });
}
