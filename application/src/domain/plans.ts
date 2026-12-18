// Group reading plans: a stretch of the Bible read in order over a set number of days, split
// as evenly as whole chapters allow. Everyone in the group sees the same reading each day.
import { addDays, daysBetween, isDayKey, type DayKey } from './dates.ts';
import { TOTAL_CHAPTERS, chapterAt, chapterIndex, findBook, passagesBetween, type Passage } from './passages.ts';

export type ChapterRef = { book: string; chapter: number };

export type Plan = {
  title: string;
  start: ChapterRef;
  end: ChapterRef;
  days: number;
  startDay: DayKey;
};

export type PlanPreset = Omit<Plan, 'startDay'> & { key: string };

export const MAX_PLAN_DAYS = 730;

export const PLAN_PRESETS: PlanPreset[] = [
  { key: 'bible-year', title: 'The Bible in a year', start: { book: 'Genesis', chapter: 1 }, end: { book: 'Revelation', chapter: 22 }, days: 365 },
  { key: 'nt-90', title: 'New Testament in 90 days', start: { book: 'Matthew', chapter: 1 }, end: { book: 'Revelation', chapter: 22 }, days: 90 },
  { key: 'gospels-30', title: 'The Gospels in 30 days', start: { book: 'Matthew', chapter: 1 }, end: { book: 'John', chapter: 21 }, days: 30 },
  { key: 'john-21', title: 'John in 21 days', start: { book: 'John', chapter: 1 }, end: { book: 'John', chapter: 21 }, days: 21 },
  { key: 'psalms-30', title: 'Psalms in 30 days', start: { book: 'Psalms', chapter: 1 }, end: { book: 'Psalms', chapter: 150 }, days: 30 },
  { key: 'proverbs-31', title: 'Proverbs in 31 days', start: { book: 'Proverbs', chapter: 1 }, end: { book: 'Proverbs', chapter: 31 }, days: 31 },
  { key: 'acts-28', title: 'Acts in 28 days', start: { book: 'Acts', chapter: 1 }, end: { book: 'Acts', chapter: 28 }, days: 28 },
];

export function planFromPreset(preset: PlanPreset, startDay: DayKey): Plan {
  return { title: preset.title, start: preset.start, end: preset.end, days: preset.days, startDay };
}

/**
 * A plan with its chapters in order and a sensible length, or null when it can't be read.
 * No more days than chapters, so every day has a reading; a missing length means a chapter a day.
 */
export function cleanPlan(plan: Plan): Plan | null {
  const a = findBook(String(plan?.start?.book ?? ''));
  const z = findBook(String(plan?.end?.book ?? ''));
  if (!a || !z || !isDayKey(plan.startDay)) return null;
  let first = chapterIndex(a.name, Number(plan.start.chapter));
  let last = chapterIndex(z.name, Number(plan.end.chapter));
  if (last < first) [first, last] = [last, first];
  const chapters = last - first + 1;
  const asked = Number.isFinite(plan.days) ? Math.round(plan.days) : chapters;
  const days = Math.max(1, Math.min(MAX_PLAN_DAYS, chapters, asked));
  const title = String(plan.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Reading plan';
  return { title, start: chapterAt(first), end: chapterAt(last), days, startDay: plan.startDay };
}

export function planChapters(plan: Plan): number {
  return chapterIndex(plan.end.book, plan.end.chapter) - chapterIndex(plan.start.book, plan.start.chapter) + 1;
}

/** Day 1 is the start day. Before the start it is 0 or less; after the end, more than `days`. */
export function planDayNumber(plan: Plan, day: DayKey): number {
  return daysBetween(plan.startDay, day) + 1;
}

export function planEndDay(plan: Plan): DayKey {
  return addDays(plan.startDay, plan.days - 1);
}

/** The reading for plan day `n` (1-based), or an empty list outside the plan. */
export function readingForDayNumber(plan: Plan, n: number): Passage[] {
  if (n < 1 || n > plan.days) return [];
  const first = chapterIndex(plan.start.book, plan.start.chapter);
  const total = planChapters(plan);
  const from = first + Math.floor(((n - 1) * total) / plan.days);
  const to = first + Math.floor((n * total) / plan.days);
  return passagesBetween(from, Math.min(to, first + total, TOTAL_CHAPTERS));
}

export function readingFor(plan: Plan, day: DayKey): Passage[] {
  return readingForDayNumber(plan, planDayNumber(plan, day));
}

export type PlanStatus =
  | { kind: 'upcoming'; startsIn: number }
  | { kind: 'active'; dayNumber: number; reading: Passage[] }
  | { kind: 'finished' };

export function planStatus(plan: Plan, today: DayKey): PlanStatus {
  // A plan saved by something other than cleanPlan shows as over rather than breaking the screen.
  if (!findBook(String(plan.start?.book ?? '')) || !findBook(String(plan.end?.book ?? '')) || !isDayKey(plan.startDay)) {
    return { kind: 'finished' };
  }
  const n = planDayNumber(plan, today);
  if (n < 1) return { kind: 'upcoming', startsIn: 1 - n };
  if (n > plan.days) return { kind: 'finished' };
  return { kind: 'active', dayNumber: n, reading: readingForDayNumber(plan, n) };
}
