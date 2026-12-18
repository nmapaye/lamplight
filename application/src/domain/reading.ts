// Your lifetime reading: which chapters of the Bible you've read, and your longest streak.
import { addDays, type DayKey } from './dates.ts';
import { BOOKS, TOTAL_CHAPTERS, chapterIndex, findBook, type Passage } from './passages.ts';

/** Each chapter's index (see chapterIndex) that `passages` cover. Unknown books are skipped. */
export function chaptersOf(passages: readonly Passage[]): number[] {
  const out: number[] = [];
  for (const p of passages) {
    if (!findBook(p.book)) continue;
    for (let c = Math.min(p.from, p.to); c <= Math.max(p.from, p.to); c += 1) out.push(chapterIndex(p.book, c));
  }
  return out;
}

/** The chapters as a hex bitmap, one bit per chapter: compact enough for one small document. */
export function encodeChapters(chapters: Iterable<number>): string {
  const bytes = new Uint8Array(Math.ceil(TOTAL_CHAPTERS / 8));
  for (const c of chapters) if (c >= 0 && c < TOTAL_CHAPTERS) bytes[c >> 3] |= 1 << (c & 7);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function decodeChapters(hex: string): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < hex.length / 2; i += 1) {
    const b = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (!b) continue;
    for (let bit = 0; bit < 8; bit += 1) if (b & (1 << bit)) out.add(i * 8 + bit);
  }
  return out;
}

/** Chapters read, books read through (every chapter), and the share of the whole Bible. */
export function readingTotals(chapters: ReadonlySet<number>): { chapters: number; books: number; share: number } {
  let at = 0;
  let books = 0;
  for (const b of BOOKS) {
    let all = true;
    for (let c = 0; c < b.chapters && all; c += 1) all = chapters.has(at + c);
    if (all) books += 1;
    at += b.chapters;
  }
  return { chapters: chapters.size, books, share: chapters.size / TOTAL_CHAPTERS };
}

/** How many of `book`'s chapters you've read, of how many. */
export function bookProgress(chapters: ReadonlySet<number>, book: string): { read: number; total: number } {
  const b = findBook(book);
  if (!b) return { read: 0, total: 0 };
  const start = chapterIndex(b.name, 1);
  let read = 0;
  for (let c = 0; c < b.chapters; c += 1) if (chapters.has(start + c)) read += 1;
  return { read, total: b.chapters };
}

/** The longest run of days in a row among `days`. */
export function longestRun(days: Iterable<DayKey>): number {
  const set = new Set(days);
  let best = 0;
  for (const d of set) {
    if (set.has(addDays(d, -1))) continue;
    let run = 1;
    while (set.has(addDays(d, run))) run += 1;
    best = Math.max(best, run);
  }
  return best;
}
