import type { Book } from './domain/passages.ts';
import { BOOKS } from './domain/passages.ts';

export const WEBP_BOOK_IDS = [
  'GEN', 'EXO', 'LEV', 'NUM', 'DEU', 'JOS', 'JDG', 'RUT', '1SA', '2SA',
  '1KI', '2KI', '1CH', '2CH', 'EZR', 'NEH', 'EST', 'JOB', 'PSA', 'PRO',
  'ECC', 'SOL', 'ISA', 'JER', 'LAM', 'EZE', 'DAN', 'HOS', 'JOE', 'AMO',
  'OBA', 'JON', 'MIC', 'NAH', 'HAB', 'ZEP', 'HAG', 'ZEC', 'MAL', 'MAT',
  'MAR', 'LUK', 'JOH', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHI',
  'COL', '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAM', '1PE',
  '2PE', '1JO', '2JO', '3JO', 'JUD', 'REV',
];

type Verse = [number, string];

export function readChapter(book: Book, chapter: number): Verse[] {
  // Defer loading the bundled text until the reader opens.
  const text = require('../assets/scripture/webp.json') as Record<string, Record<number, Verse[]>>;
  const index = BOOKS.findIndex((entry) => entry.name === book.name);
  return text[WEBP_BOOK_IDS[index]]?.[chapter] ?? [];
}
