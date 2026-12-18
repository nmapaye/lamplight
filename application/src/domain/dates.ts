// Day keys are the reader's local calendar date as YYYY-MM-DD. A check-in belongs to the
// day on the phone of the person who made it.

export type DayKey = string;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isDayKey(value: unknown): value is DayKey {
  if (typeof value !== 'string') return false;
  const m = DAY_RE.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** The local calendar date of `date` on this device. */
export function dayKey(date: Date = new Date()): DayKey {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local midnight at the start of `key` on this device. */
export function parseDayKey(key: DayKey): Date {
  const m = DAY_RE.exec(key);
  if (!m) throw new Error(`Not a day key: ${key}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toUtc(key: DayKey): Date {
  const m = DAY_RE.exec(key);
  if (!m) throw new Error(`Not a day key: ${key}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function fromUtc(date: Date): DayKey {
  return date.toISOString().slice(0, 10);
}

export function addDays(key: DayKey, days: number): DayKey {
  const d = toUtc(key);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUtc(d);
}

/** Whole days from `a` to `b` (positive when b is later). */
export function daysBetween(a: DayKey, b: DayKey): number {
  return Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);
}

/** 0 is Sunday, as in Date.getDay. */
export function weekday(key: DayKey): number {
  return toUtc(key).getUTCDay();
}

/** The seven days of the week (Sunday first) that contains `key`. */
export function weekOf(key: DayKey): DayKey[] {
  const start = addDays(key, -weekday(key));
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const LONG_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortWeekday(key: DayKey): string {
  return SHORT_DAYS[weekday(key)];
}

/** "Today", "Yesterday", "Monday" within the week, else "Mar 4". */
export function relativeDay(key: DayKey, today: DayKey): string {
  const diff = daysBetween(key, today);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return LONG_DAYS[weekday(key)];
  const d = toUtc(key);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Mar 4". */
export function shortDate(key: DayKey): string {
  const d = toUtc(key);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** A calendar month as YYYY-MM. */
export type MonthKey = string;

export function monthOf(day: DayKey): MonthKey {
  return day.slice(0, 7);
}

export function addMonths(month: MonthKey, count: number): MonthKey {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Weekday initials in display order, Sunday first. */
export const WEEK_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

/** A Sunday-first month grid. Null fills the cells outside the month. */
export function monthGrid(month: MonthKey): (DayKey | null)[][] {
  const first = `${month}-01`;
  const length = daysBetween(first, `${addMonths(month, 1)}-01`);
  const cells: (DayKey | null)[] = [
    ...Array.from({ length: weekday(first) }, () => null),
    ...Array.from({ length }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, row) => cells.slice(row * 7, row * 7 + 7));
}
