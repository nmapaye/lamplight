// The Insights section on Main and the weekly report on your profile, from your check-ins.
import { addDays, weekOf, type DayKey, type MonthKey } from './dates.ts';
import { BOOKS, type Passage } from './passages.ts';

export type MonthInsights = {
  /** Days in the month with a check-in. */
  days: number;
  /** Books in the passages you checked in, in Bible order, with the number of days each came up. */
  books: { book: string; days: number }[];
};

export function monthInsights(checkIns: readonly { day: DayKey; passages: readonly Passage[] }[], month: MonthKey): MonthInsights {
  const inMonth = checkIns.filter((c) => c.day.startsWith(`${month}-`));
  const days = new Set(inMonth.map((c) => c.day)).size;
  const perBook = new Map<string, Set<DayKey>>();
  for (const c of inMonth) {
    for (const p of c.passages) perBook.set(p.book, (perBook.get(p.book) ?? new Set()).add(c.day));
  }
  const order = (book: string) => {
    const i = BOOKS.findIndex((b) => b.name === book);
    return i === -1 ? BOOKS.length : i;
  };
  const books = [...perBook].map(([book, d]) => ({ book, days: d.size })).sort((a, b) => order(a.book) - order(b.book));
  return { days, books };
}

/** Days with a check-in in each of the last `weeks` weeks (Sunday to Saturday), oldest first, ending with this week. */
export function weeklyReport(days: Iterable<DayKey>, today: DayKey, weeks: number): { start: DayKey; days: number }[] {
  const read = new Set(days);
  const thisWeek = weekOf(today)[0];
  return Array.from({ length: weeks }, (_, i) => {
    const week = weekOf(addDays(thisWeek, -7 * (weeks - 1 - i)));
    return { start: week[0], days: week.filter((d) => read.has(d)).length };
  });
}
