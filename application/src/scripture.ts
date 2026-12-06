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
type EditionText = Record<string, Record<number, Verse[]>>;

// Each loader defers parsing the bundled text until that edition is read.
export const SCRIPTURE_EDITIONS = {
  webp: { title: 'World English Bible', abbreviation: 'WEB', load: (): EditionText => require('../assets/scripture/webp.json') },
  asv: { title: 'American Standard Version', abbreviation: 'ASV', load: (): EditionText => require('../assets/scripture/asv.json') },
  rv1909: { title: 'Reina-Valera 1909', abbreviation: 'RV1909', load: (): EditionText => require('../assets/scripture/rv1909.json') },
  lsg: { title: 'Louis Segond 1910', abbreviation: 'LSG', load: (): EditionText => require('../assets/scripture/lsg.json') },
} as const;

export type ScriptureEdition = keyof typeof SCRIPTURE_EDITIONS;

export function readChapter(edition: ScriptureEdition, book: Book, chapter: number): Verse[] {
  const text = SCRIPTURE_EDITIONS[edition].load();
  const index = BOOKS.findIndex((entry) => entry.name === book.name);
  return text[WEBP_BOOK_IDS[index]]?.[chapter] ?? [];
}
