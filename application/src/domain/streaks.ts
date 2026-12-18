import { addDays, daysBetween, type DayKey } from './dates.ts';

/** A run of consecutive days, stored on a profile (personal) or a group (everyone read). */
export type Streak = { count: number; lastDay: DayKey | null };

export const EMPTY_STREAK: Streak = { count: 0, lastDay: null };

/** The streak after `day` is completed. Completing the same day twice changes nothing. */
export function extendStreak(streak: Streak | null | undefined, day: DayKey): Streak {
  const s = streak ?? EMPTY_STREAK;
  if (!s.lastDay) return { count: 1, lastDay: day };
  const gap = daysBetween(s.lastDay, day);
  if (gap === 0) return s;
  if (gap < 0) return s; // an older day never rewrites a newer streak
  if (gap === 1) return { count: s.count + 1, lastDay: day };
  return { count: 1, lastDay: day };
}

/**
 * The streak as shown today: it stays alive through today while yesterday was done. A last day
 * after today (checked in further east, then travelled west) still counts.
 */
export function liveStreak(streak: Streak | null | undefined, today: DayKey): number {
  if (!streak?.lastDay) return 0;
  return daysBetween(streak.lastDay, today) <= 1 ? streak.count : 0;
}

/** Consecutive days in `days` ending today, or ending yesterday when today is still open. */
export function streakFromDays(days: Iterable<DayKey>, today: DayKey): number {
  const set = new Set(days);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** Streak lengths worth celebrating. */
export const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365, 500, 1000] as const;

/** The milestone reached exactly at `count`, or null. */
export function milestoneAt(count: number): number | null {
  return (MILESTONES as readonly number[]).includes(count) ? count : null;
}
