import type { DayKey } from './dates.ts';

/** Everyone in a group reads together; twelve is the most a group holds. */
export const MAX_GROUP_SIZE = 12;
export const MAX_GROUP_NAME = 40;

export function seatsLeft(memberCount: number): number {
  return Math.max(0, MAX_GROUP_SIZE - memberCount);
}

/** How many of `candidates` fit, keeping their order. Members already in the group are skipped. */
export function fitToGroup(memberIds: readonly string[], candidates: readonly string[]): {
  accepted: string[];
  overflow: string[];
} {
  const present = new Set(memberIds);
  const fresh = candidates.filter((id, i) => !present.has(id) && candidates.indexOf(id) === i);
  const room = seatsLeft(memberIds.length);
  return { accepted: fresh.slice(0, room), overflow: fresh.slice(room) };
}

export function cleanGroupName(input: string): string {
  return input.replace(/\s+/g, ' ').trim().slice(0, MAX_GROUP_NAME);
}

export type DayMark = { uid: string; day: DayKey };

/** For each member, which of `days` they checked in on. Members keep the group's order. */
export function weekGrid(
  memberIds: readonly string[],
  marks: readonly DayMark[],
  days: readonly DayKey[],
): { uid: string; days: boolean[] }[] {
  const done = new Set(marks.map((m) => `${m.uid}|${m.day}`));
  return memberIds.map((uid) => ({ uid, days: days.map((d) => done.has(`${uid}|${d}`)) }));
}

/** Members who read on `day`, and who is still to read. */
export function dayStatus(memberIds: readonly string[], marks: readonly DayMark[], day: DayKey) {
  const readers = new Set(marks.filter((m) => m.day === day).map((m) => m.uid));
  const read = memberIds.filter((id) => readers.has(id));
  const waiting = memberIds.filter((id) => !readers.has(id));
  return { read, waiting, everyone: memberIds.length > 0 && waiting.length === 0 };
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

const AVATAR_HUES = [18, 36, 152, 200, 222, 262, 330, 96];

/** A stable colour hue for a person's initials circle. */
export function avatarHue(uid: string): number {
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_HUES[h % AVATAR_HUES.length];
}
