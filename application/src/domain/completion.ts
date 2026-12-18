import type { DayKey } from './dates.ts';
import { streakFromDays } from './streaks.ts';

/** When someone was in a group, in this phone's dates. `left` is null while they're still in it. */
export type MembershipPeriod = {
  uid: string;
  joined: DayKey | null;
  left: DayKey | null;
};

/** Who read on each day, by day. */
type Readers = Readonly<Record<DayKey, readonly string[]>>;

export type GroupDayCompletion = {
  readers: string[];
  /** Everyone who counts that day, or null when only the number of members is known. */
  memberIds: ReadonlySet<string> | null;
  total: number;
  share: number;
  mine: boolean;
};

/**
 * Who was in the group when any day from `from` through `to` ended. Joining counts from that
 * day; leaving stops counting from that day, so it can't hold back those who stay.
 */
function membersInRange(periods: readonly MembershipPeriod[], from: DayKey, to: DayKey): Set<string> {
  const members = new Set<string>();
  for (const { uid, joined, left } of periods) {
    if ((joined && joined > to) || (left && left <= from)) continue;
    members.add(uid);
  }
  return members;
}

/** Number of people who belonged to the group during the displayed week, or read in it. */
export function groupWeekPopulation(
  periods: readonly MembershipPeriod[],
  from: DayKey,
  to: DayKey,
  readers: Iterable<string>,
): number {
  const members = membersInRange(periods, from, to);
  for (const uid of readers) members.add(uid);
  return members.size;
}

/** Whether someone had joined by the end of `day`, as far as the recorded dates say. */
function joinedBy(periods: readonly MembershipPeriod[], uid: string, day: DayKey): boolean {
  const stays = periods.filter((p) => p.uid === uid);
  return stays.length === 0 || stays.some((p) => !p.joined || p.joined <= day);
}

/**
 * How much of a group read on a day. Each member counts from the day they joined: before it they
 * aren't expected, and a quiet time from before it doesn't count for the group. A reader mark
 * from someone who left later that day still counts, and so does one from someone whose dates
 * weren't kept. Without `periods` it goes by `fallbackCount`, the members the group has now;
 * without either, nothing is complete.
 */
export function groupDayCompletion(
  periods: readonly MembershipPeriod[] | null,
  marks: readonly string[],
  day: DayKey,
  me: string,
  fallbackCount: number | null = null,
): GroupDayCompletion {
  const readers = [...new Set(marks)].filter((uid) => !periods || joinedBy(periods, uid, day));
  const memberIds = periods && membersInRange(periods, day, day);
  for (const uid of readers) memberIds?.add(uid);
  const total = memberIds ? memberIds.size : Math.max(fallbackCount ?? 0, readers.length);
  const known = memberIds !== null || fallbackCount !== null;
  return {
    readers,
    memberIds,
    total,
    share: known && total ? readers.length / total : 0,
    mine: readers.includes(me),
  };
}

/**
 * Changes whenever anything a group's card draws does. The share is part of it: while the member
 * count loads, a group where everyone has read already says "2 of 2" with a share of 0.
 */
export function completionKey({ readers, total, share, mine }: GroupDayCompletion): string {
  return `${readers.length}/${total}/${share}/${mine}`;
}

/** Members who joined on each day after the group was made, earliest first, for a calendar's join points. */
export function joinPoints(periods: readonly MembershipPeriod[] | null, firstDay: DayKey | null, from: DayKey, to: DayKey): { day: DayKey; uids: string[] }[] {
  const byDay = new Map<DayKey, Set<string>>();
  for (const { uid, joined } of periods ?? []) {
    if (!joined || joined < from || joined > to || (firstDay !== null && joined <= firstDay)) continue;
    byDay.set(joined, (byDay.get(joined) ?? new Set()).add(uid));
  }
  return [...byDay].map(([day, uids]) => ({ day, uids: [...uids] })).sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * A past group day where someone was expected and nobody read: a dashed ring. Only from the day
 * the group was made (`firstDay`), and none while that date isn't known yet (null), since until
 * member dates load the count of members now stands in for every day.
 */
export function groupDayMissed(
  progress: Pick<GroupDayCompletion, 'total' | 'readers'>,
  day: DayKey,
  today: DayKey,
  firstDay: DayKey | null,
): boolean {
  return firstDay !== null && day >= firstDay && day < today && progress.total > 0 && progress.readers.length === 0;
}

/**
 * A past day of yours with no quiet time: a dashed ring. Days before your account was made
 * (`firstDay`, when known) weren't yours to miss.
 */
export function myDayMissed(day: DayKey, today: DayKey, done: boolean, firstDay: DayKey | null): boolean {
  return day < today && !done && (firstDay === null || day >= firstDay);
}

/** The days on which everyone in the group read: the gold ones. */
export function completeDays(byDay: Readers, periods: readonly MembershipPeriod[] | null, count: number | null): DayKey[] {
  return Object.keys(byDay).filter((day) => groupDayCompletion(periods, byDay[day], day, '', count).share === 1);
}

/**
 * The group streak: days in a row on which everyone in the group read, ending today, or ending
 * yesterday while today is still open. One person missing a day ends it.
 */
export function groupStreak(byDay: Readers, periods: readonly MembershipPeriod[] | null, count: number | null, today: DayKey): number {
  return streakFromDays(completeDays(byDay, periods, count), today);
}

/** A group's totals over `byDay`: quiet times logged, one per person per day, and complete days. */
export function groupTotals(byDay: Readers, periods: readonly MembershipPeriod[] | null, count: number | null): { quietTimes: number; completeDays: number } {
  return {
    quietTimes: Object.values(byDay).reduce((sum, readers) => sum + readers.length, 0),
    completeDays: completeDays(byDay, periods, count).length,
  };
}

/** Match the contribution dot to a completed shape, using a flat color. */
export function partDotTone(mine: boolean, full: boolean): 'hollow' | 'green' | 'gold' {
  return !mine ? 'hollow' : full ? 'gold' : 'green';
}
