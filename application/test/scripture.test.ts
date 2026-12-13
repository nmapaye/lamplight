import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  BOOKS,
  chapterGridColumns,
  chapterNumbers,
  filterBooks,
  findBook,
  parseBookSearch,
  quickJumpTarget,
} from '../src/domain/passages.ts';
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

test('ESV stays paused and only public-domain editions are registered', () => {
  assert.deepEqual(Object.keys(SCRIPTURE_EDITIONS), ['webp', 'asv', 'rv1909', 'lsg']);
  assert.equal('esv' in SCRIPTURE_EDITIONS, false);
});

test('Scripture picker helpers cover Old/New, search across testaments, Psalm 150, and Dynamic Type', () => {
  assert.equal(filterBooks('', 'OT').length, 39);
  assert.equal(filterBooks('', 'NT').length, 27);

  // Search ignores the active testament filter so any book is reachable immediately.
  assert.equal(filterBooks('psalm', 'NT')[0]?.name, 'Psalms');
  assert.equal(filterBooks('1cor', 'OT')[0]?.name, '1 Corinthians');
  assert.equal(filterBooks('Psalm 150')[0]?.name, 'Psalms');

  assert.deepEqual(parseBookSearch('1 John 3'), { text: '1 John', chapter: 3 });
  assert.deepEqual(parseBookSearch('1 John'), { text: '1 John', chapter: null });
  assert.deepEqual(quickJumpTarget('Psalm 150'), { book: findBook('Psalms')!, chapter: 150 });
  assert.equal(quickJumpTarget('Psalms 151'), null);

  const psalms = findBook('Psalms')!;
  const chapters = chapterNumbers(psalms);
  assert.equal(chapters.length, 150);
  assert.equal(chapters[0], 1);
  assert.equal(chapters.at(-1), 150);

  const scales = [1.0, 1.35, 1.8, 2.5, 3.5].map((scale) => chapterGridColumns(335, scale));
  for (const cols of scales) {
    assert.ok(cols >= 3 && cols <= 6);
  }
  assert.ok(scales[0] >= scales[1] && scales[1] >= scales[2] && scales[2] >= scales[3]);
});
