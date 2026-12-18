// The 66 books with their chapter counts, for naming what was read at check-in.
import { VERSE_COUNTS } from './verseCounts.ts';

export type Book = {
  name: string;
  /** For tight spaces: "Gen", "1 Sam", "Matt". */
  short: string;
  chapters: number;
  testament: 'OT' | 'NT';
};

const RAW: [string, number][] = [
  ['Genesis', 50], ['Exodus', 40], ['Leviticus', 27], ['Numbers', 36], ['Deuteronomy', 34],
  ['Joshua', 24], ['Judges', 21], ['Ruth', 4], ['1 Samuel', 31], ['2 Samuel', 24],
  ['1 Kings', 22], ['2 Kings', 25], ['1 Chronicles', 29], ['2 Chronicles', 36], ['Ezra', 10],
  ['Nehemiah', 13], ['Esther', 10], ['Job', 42], ['Psalms', 150], ['Proverbs', 31],
  ['Ecclesiastes', 12], ['Song of Solomon', 8], ['Isaiah', 66], ['Jeremiah', 52], ['Lamentations', 5],
  ['Ezekiel', 48], ['Daniel', 12], ['Hosea', 14], ['Joel', 3], ['Amos', 9],
  ['Obadiah', 1], ['Jonah', 4], ['Micah', 7], ['Nahum', 3], ['Habakkuk', 3],
  ['Zephaniah', 3], ['Haggai', 2], ['Zechariah', 14], ['Malachi', 4],
  ['Matthew', 28], ['Mark', 16], ['Luke', 24], ['John', 21], ['Acts', 28],
  ['Romans', 16], ['1 Corinthians', 16], ['2 Corinthians', 13], ['Galatians', 6], ['Ephesians', 6],
  ['Philippians', 4], ['Colossians', 4], ['1 Thessalonians', 5], ['2 Thessalonians', 3], ['1 Timothy', 6],
  ['2 Timothy', 4], ['Titus', 3], ['Philemon', 1], ['Hebrews', 13], ['James', 5],
  ['1 Peter', 5], ['2 Peter', 3], ['1 John', 5], ['2 John', 1], ['3 John', 1],
  ['Jude', 1], ['Revelation', 22],
];

// Short names for the book tiles at check-in, in the same order as RAW.
const SHORT = [
  'Gen', 'Exod', 'Lev', 'Num', 'Deut', 'Josh', 'Judg', 'Ruth', '1 Sam', '2 Sam',
  '1 Kgs', '2 Kgs', '1 Chr', '2 Chr', 'Ezra', 'Neh', 'Esth', 'Job', 'Ps', 'Prov',
  'Eccl', 'Song', 'Isa', 'Jer', 'Lam', 'Ezek', 'Dan', 'Hos', 'Joel', 'Amos',
  'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal',
  'Matt', 'Mark', 'Luke', 'John', 'Acts', 'Rom', '1 Cor', '2 Cor', 'Gal', 'Eph',
  'Phil', 'Col', '1 Thess', '2 Thess', '1 Tim', '2 Tim', 'Titus', 'Phlm', 'Heb', 'Jas',
  '1 Pet', '2 Pet', '1 John', '2 John', '3 John', 'Jude', 'Rev',
] as const;

export const BOOKS: Book[] = RAW.map(([name, chapters], i) => ({ name, short: SHORT[i], chapters, testament: i < 39 ? 'OT' : 'NT' }));

/** A run of numbers, first to last, such as chapters or verses. */
export type NumberRange = { from: number; to: number };

/**
 * Chapters `from` to `to` of a book. `verses` narrows a single chapter (from === to) to some of
 * its verses; without it the whole chapters count.
 */
export type Passage = { book: string; from: number; to: number; verses?: NumberRange };

export function findBook(name: string): Book | undefined {
  const key = name.trim().toLowerCase();
  return BOOKS.find((b) => b.name.toLowerCase() === key);
}

/** Verses in a chapter, as the bundled World English Bible numbers them; 0 if there is no such chapter. */
export function verseCount(book: string, chapter: number): number {
  const i = BOOKS.findIndex((b) => b.name === findBook(book)?.name);
  return VERSE_COUNTS[i]?.[chapter - 1] ?? 0;
}

/** A whole chapter number inside the book; anything that isn't a number becomes chapter 1. */
function clampChapter(book: Book, n: number): number {
  return Number.isFinite(n) ? Math.min(book.chapters, Math.max(1, Math.round(n))) : 1;
}

/**
 * Clamps chapters into the book and orders them. Returns null for an unknown book. `verses`
 * applies only to a single chapter and is dropped when it covers the whole chapter.
 */
export function makePassage(book: string, from: number, to: number = from, verses?: NumberRange): Passage | null {
  const b = findBook(book);
  if (!b) return null;
  const a = clampChapter(b, from);
  const z = clampChapter(b, to);
  const chapters = { book: b.name, from: Math.min(a, z), to: Math.max(a, z) };
  if (!verses || chapters.from !== chapters.to) return chapters;
  const max = verseCount(b.name, chapters.from);
  const clamp = (n: number) => (Number.isFinite(n) ? Math.min(max, Math.max(1, Math.round(n))) : 1);
  const first = Math.min(clamp(verses.from), clamp(verses.to));
  const last = Math.max(clamp(verses.from), clamp(verses.to));
  return first === 1 && last === max ? chapters : { ...chapters, verses: { from: first, to: last } };
}

function covers(q: Passage, p: Passage): boolean {
  if (q.book !== p.book || p.from < q.from || q.to < p.to) return false;
  if (!q.verses) return true;
  return !!p.verses && q.verses.from <= p.verses.from && p.verses.to <= q.verses.to;
}

/** Whether `p` is already inside one of the passages in `list`. */
export function hasPassage(list: readonly Passage[], p: Passage): boolean {
  return list.some((q) => covers(q, p));
}

/** `list` with `p` added at the end, unless it is already covered or the list is full. */
export function addPassage(list: readonly Passage[], p: Passage, max: number): Passage[] {
  return hasPassage(list, p) || list.length >= max ? [...list] : [...list, p];
}

/**
 * The picker's chapters or verses after tapping number `n`: the first tap picks one, a second
 * tap on another picks everything between, tapping the single pick clears it, and a tap after
 * a range starts over.
 */
export function tapRange(range: NumberRange | null, n: number): NumberRange | null {
  if (!range) return { from: n, to: n };
  if (range.from !== range.to) return { from: n, to: n };
  if (n === range.from) return null;
  return { from: Math.min(range.from, n), to: Math.max(range.from, n) };
}

/** "Genesis 3", "Genesis 3–5", "John 3:16", "John 3:16–21", or "Jude" for one-chapter books. */
export function formatPassage(p: Passage): string {
  if (p.verses) {
    const v = p.verses.from === p.verses.to ? `${p.verses.from}` : `${p.verses.from}–${p.verses.to}`;
    return `${p.book} ${p.from}:${v}`;
  }
  const b = findBook(p.book);
  if (b && b.chapters === 1) return b.name;
  return p.from === p.to ? `${p.book} ${p.from}` : `${p.book} ${p.from}–${p.to}`;
}

/**
 * The passage right after `p`, for "pick up where I left off": the rest of the chapter after
 * some verses, otherwise the next chapter.
 */
export function nextPassage(p: Passage): Passage {
  const index = BOOKS.findIndex((b) => b.name === p.book);
  const book = BOOKS[index];
  if (!book) return p;
  const max = verseCount(book.name, p.from);
  if (p.verses && p.verses.to < max) return { book: book.name, from: p.from, to: p.from, verses: { from: p.verses.to + 1, to: max } };
  if (p.to < book.chapters) return { book: book.name, from: p.to + 1, to: p.to + 1 };
  const next = BOOKS[(index + 1) % BOOKS.length];
  return { book: next.name, from: 1, to: 1 };
}

/** USFM book codes, in canon order, for links into Bible apps. */
const USFM = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA', '1KI', '2KI', '1CH', '2CH', 'EZR',
  'NEH', 'EST', 'JOB', 'PSA', 'PRO', 'ECC', 'SNG', 'ISA', 'JER', 'LAM', 'EZK', 'DAN', 'HOS', 'JOL', 'AMO',
  'OBA', 'JON', 'MIC', 'NAM', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL',
  'MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL', '1TH', '2TH', '1TI',
  '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV',
];

export function usfmCode(book: string): string | null {
  const i = BOOKS.findIndex((b) => b.name === findBook(book)?.name);
  return i >= 0 ? USFM[i] : null;
}

/** Several passages in one line: "Genesis 50, Exodus 1–2". */
export function formatPassages(list: readonly Passage[]): string {
  return list.map(formatPassage).join(', ');
}

/** Each chapter of the canon has an index from 0 (Genesis 1) to 1188 (Revelation 22). */
export const TOTAL_CHAPTERS = BOOKS.reduce((sum, b) => sum + b.chapters, 0);

const BOOK_START: number[] = (() => {
  const out: number[] = [];
  let at = 0;
  for (const b of BOOKS) {
    out.push(at);
    at += b.chapters;
  }
  return out;
})();

export function chapterIndex(book: string, chapter: number): number {
  const i = BOOKS.findIndex((b) => b.name === findBook(book)?.name);
  if (i < 0) throw new Error(`Unknown book: ${book}`);
  return BOOK_START[i] + clampChapter(BOOKS[i], chapter) - 1;
}

export function chapterAt(index: number): { book: string; chapter: number } {
  const i = Math.max(0, Math.min(TOTAL_CHAPTERS - 1, index));
  let b = BOOK_START.length - 1;
  while (BOOK_START[b] > i) b -= 1;
  return { book: BOOKS[b].name, chapter: i - BOOK_START[b] + 1 };
}

/** The chapters from index `start` up to (not including) `end`, grouped by book. */
export function passagesBetween(start: number, end: number): Passage[] {
  const out: Passage[] = [];
  for (let i = start; i < end; i += 1) {
    const { book, chapter } = chapterAt(i);
    const last = out[out.length - 1];
    if (last && last.book === book && last.to === chapter - 1) last.to = chapter;
    else out.push({ book, from: chapter, to: chapter });
  }
  return out;
}

export function chapterCount(list: readonly Passage[]): number {
  return list.reduce((sum, p) => sum + (p.to - p.from + 1), 0);
}

export type Testament = Book['testament'];

/** Splits a search into a book and an optional chapter at the end, as in "Psalm 150". */
export function parseBookSearch(raw: string): { text: string; chapter: number | null } {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  if (!collapsed) return { text: '', chapter: null };
  const match = collapsed.match(/^(.*\S)\s+(\d{1,3})$/);
  if (!match) return { text: collapsed, chapter: null };
  const [, head, digits] = match;
  // "1 John" is a book, not chapter 1 of "1".
  if (/^[123]$/.test(head)) return { text: collapsed, chapter: null };
  return { text: head, chapter: Number(digits) };
}

/**
 * Books matching a search in either testament, names that start with it first. With no search,
 * the books of `testament`, or all of them.
 */
export function filterBooks(query: string, testament?: Testament): Book[] {
  const { text } = parseBookSearch(query);
  if (!text) return testament ? BOOKS.filter((b) => b.testament === testament) : [...BOOKS];
  const lower = text.toLowerCase();
  const compact = lower.replace(/\s+/g, '');
  const prefix: Book[] = [];
  const contains: Book[] = [];
  for (const book of BOOKS) {
    const name = book.name.toLowerCase();
    const nameCompact = name.replace(/\s+/g, '');
    if (name.startsWith(lower) || nameCompact.startsWith(compact)) prefix.push(book);
    else if (name.includes(lower) || nameCompact.includes(compact)) contains.push(book);
  }
  return [...prefix, ...contains];
}

/** The chapter a search like "Psalm 150" names, when that chapter exists. */
export function quickJumpTarget(query: string): { book: Book; chapter: number } | null {
  const { text, chapter } = parseBookSearch(query);
  if (!text || chapter === null || chapter < 1) return null;
  const [book] = filterBooks(text);
  if (!book || chapter > book.chapters) return null;
  return { book, chapter };
}

/** 1 to the last chapter of a book. */
export function chapterNumbers(book: Book): number[] {
  return Array.from({ length: book.chapters }, (_, i) => i + 1);
}

/** Columns in the chapter grid: 3 to 6, fewer as the text size grows. */
export function chapterGridColumns(contentWidth: number, fontScale: number): number {
  const scale = Math.max(1, Math.min(fontScale, 2.5));
  const minCellWidth = Math.max(48, Math.ceil(44 * scale));
  const gap = 8;
  return Math.max(3, Math.min(6, Math.floor((contentWidth + gap) / (minCellWidth + gap))));
}
