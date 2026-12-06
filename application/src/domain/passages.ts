// The 66 books with their chapter counts, for naming what was read at check-in.

export type Book = { name: string; chapters: number; testament: 'OT' | 'NT' };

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

export const BOOKS: Book[] = RAW.map(([name, chapters], i) => ({ name, chapters, testament: i < 39 ? 'OT' : 'NT' }));

export type Passage = { book: string; from: number; to: number };

export function findBook(name: string): Book | undefined {
  const key = name.trim().toLowerCase();
  return BOOKS.find((b) => b.name.toLowerCase() === key);
}

/** Clamps chapters into the book and orders them. Returns null for an unknown book. */
export function makePassage(book: string, from: number, to: number = from): Passage | null {
  const b = findBook(book);
  if (!b) return null;
  const clamp = (n: number) => Math.min(b.chapters, Math.max(1, Math.round(n)));
  const a = clamp(from);
  const z = clamp(to);
  return { book: b.name, from: Math.min(a, z), to: Math.max(a, z) };
}

/** "Genesis 3", "Genesis 3–5", or "Jude" for one-chapter books. */
export function formatPassage(p: Passage): string {
  const b = findBook(p.book);
  if (b && b.chapters === 1) return b.name;
  return p.from === p.to ? `${p.book} ${p.from}` : `${p.book} ${p.from}–${p.to}`;
}

/** The passage right after `p`, for "pick up where I left off". */
export function nextPassage(p: Passage): Passage {
  const index = BOOKS.findIndex((b) => b.name === p.book);
  const book = BOOKS[index];
  if (!book) return p;
  if (p.to < book.chapters) return { book: book.name, from: p.to + 1, to: p.to + 1 };
  const next = BOOKS[(index + 1) % BOOKS.length];
  return { book: next.name, from: 1, to: 1 };
}
