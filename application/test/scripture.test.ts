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
import { VERSE_COUNTS } from '../src/domain/verseCounts.ts';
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

test('the offline picker offers only the four public-domain editions', () => {
  assert.deepEqual(Object.keys(SCRIPTURE_EDITIONS).sort(), ['asv', 'lsg', 'rv1909', 'webp']);
});

test('the verse counts match the bundled World English Bible', () => {
  const text = JSON.parse(readFileSync(new URL('../assets/scripture/webp.json', import.meta.url), 'utf8'));
  assert.equal(VERSE_COUNTS.length, BOOKS.length);
  for (const [index, book] of BOOKS.entries()) {
    const chapters = text[WEBP_BOOK_IDS[index]];
    const counts = Array.from({ length: book.chapters }, (_, c) => Math.max(...chapters[c + 1].map((v: [number, string]) => v[0])));
    assert.deepEqual(VERSE_COUNTS[index], counts, book.name);
  }
});

test('book search covers both testaments, chapter jumps and large text', () => {
  assert.equal(filterBooks('', 'OT').length, 39);
  assert.equal(filterBooks('', 'NT').length, 27);

  // A search looks in both testaments, whichever one is chosen.
  assert.equal(filterBooks('psalm', 'NT')[0]?.name, 'Psalms');
  assert.equal(filterBooks('1cor', 'OT')[0]?.name, '1 Corinthians');
  assert.equal(filterBooks('Psalm 150')[0]?.name, 'Psalms');

  assert.deepEqual(parseBookSearch('1 John 3'), { text: '1 John', chapter: 3 });
  assert.deepEqual(parseBookSearch('1 John'), { text: '1 John', chapter: null });
  assert.deepEqual(quickJumpTarget('Psalm 150'), { book: findBook('Psalms')!, chapter: 150 });
  assert.equal(quickJumpTarget('Psalms 151'), null);

  const chapters = chapterNumbers(findBook('Psalms')!);
  assert.equal(chapters.length, 150);
  assert.equal(chapters[0], 1);
  assert.equal(chapters.at(-1), 150);

  const columns = [1.0, 1.35, 1.8, 2.5, 3.5].map((scale) => chapterGridColumns(335, scale));
  for (const count of columns) assert.ok(count >= 3 && count <= 6);
  assert.ok(columns[0] >= columns[1] && columns[1] >= columns[2] && columns[2] >= columns[3]);
});
