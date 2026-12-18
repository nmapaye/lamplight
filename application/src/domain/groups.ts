import type { DayKey } from './dates.ts';

/** Groups have no size limit. Names and descriptions do. */
export const MAX_GROUP_NAME = 40;
export const MAX_GROUP_DESCRIPTION = 300;

export type Role = 'admin' | 'member';

/** How many groups Main shows. With more than this, you pin which ones. */
export const PINS = 3;

/**
 * Which of `ids` (most recently active first) Main shows: all of them up to PINS; past that,
 * the ones you pinned that you're still in, or until you've pinned any, the PINS most recently
 * active.
 */
export function shownGroupIds(ids: readonly string[], pinned: readonly string[] | null): string[] {
  if (ids.length <= PINS) return [...ids];
  if (pinned === null) return ids.slice(0, PINS);
  const present = new Set(ids);
  return pinned.filter((id) => present.has(id)).slice(0, PINS);
}

/** Pins or unpins `id` among `shown`; 'full' when PINS are already pinned. */
export function togglePin(shown: readonly string[], id: string): string[] | 'full' {
  if (shown.includes(id)) return shown.filter((g) => g !== id);
  if (shown.length >= PINS) return 'full';
  return [...shown, id];
}

/** Members already in the group, and repeats, are left out; order is kept. */
export function newMembers(memberIds: Iterable<string>, candidates: readonly string[]): string[] {
  const present = new Set(memberIds);
  return candidates.filter((id, i) => !present.has(id) && candidates.indexOf(id) === i);
}

export function cleanGroupName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME);
}

export function cleanDescription(input: string): string {
  return input.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_GROUP_DESCRIPTION);
}

/** One week of a group: readers each day, the share of the group that read, and the average. */
export function weekInsights(readersByDay: Readonly<Record<DayKey, number>>, memberCount: number, days: readonly DayKey[], today: DayKey) {
  const counted = days.filter((d) => d <= today);
  const perDay = days.map((d) => ({
    day: d,
    readers: readersByDay[d] ?? 0,
    share: memberCount > 0 ? Math.min(1, (readersByDay[d] ?? 0) / memberCount) : 0,
    future: d > today,
  }));
  const average = counted.length && memberCount > 0
    ? counted.reduce((sum, d) => sum + Math.min(1, (readersByDay[d] ?? 0) / memberCount), 0) / counted.length
    : 0;
  const best = perDay.filter((d) => !d.future).reduce((top, d) => (d.readers > top ? d.readers : top), 0);
  return { perDay, average, best };
}

/**
 * How many days of `week` each person read, from the day documents' reader lists. Only people
 * who read at least once are listed, most days first.
 */
export function weekTally(readersByDay: Readonly<Record<DayKey, readonly string[]>>, week: readonly DayKey[]): { uid: string; days: number }[] {
  const counts = new Map<string, number>();
  for (const day of week) {
    for (const uid of readersByDay[day] ?? []) counts.set(uid, (counts.get(uid) ?? 0) + 1);
  }
  return [...counts].map(([uid, days]) => ({ uid, days })).sort((a, b) => b.days - a.days || a.uid.localeCompare(b.uid));
}

/** Who can change what in a group. The owner can do everything an admin can. */
export function canManage(input: { me: string; ownerId: string; role: Role | null }): boolean {
  return input.me === input.ownerId || input.role === 'admin';
}

/** Id of the friendship document between two people: the two ids sorted and joined. */
export function pairId(a: string, b: string): string {
  if (a === b) throw new Error('A friendship needs two people.');
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/** Id of a check-in inside a group: one per person per day. */
export function groupCheckInId(uid: string, day: DayKey): string {
  return `${uid}_${day}`;
}

/** Display names in a short sentence: "Ana", "Ana and Ben", "Ana, Ben and 3 others". */
export function namesSentence(names: readonly string[], max = 2): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const rest = names.length - max;
  return `${names.slice(0, max).join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Which of `colors` colors a group without a photo gets: always the same one for its id. */
export function groupColorIndex(id: string, colors: number): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % colors;
}
