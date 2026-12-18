import type { DayKey } from './dates.ts';
import { liveStreak, type Streak } from './streaks.ts';

/**
 * What the home-screen and lock-screen widgets show. Written as JSON into the shared app group;
 * targets/widget/Snapshot.swift decodes the same shape.
 */
export type WidgetSnapshot = {
  day: DayKey;
  myName: string;
  checkedIn: boolean;
  myStreak: number;
  groups: {
    name: string;
    read: number;
    /** Members, at least `read`; null before the count loads. */
    total: number | null;
    /** Days in a row everyone in the group read, as of `day`. */
    streak: number;
    /** First names of today's newest readers, newest first, at most WIDGET_NAMES. */
    readers: string[];
  }[];
  /** Newest check-in from someone else today, for the "who just read" widget. */
  latest: { name: string; passage: string | null; group: string } | null;
};

export type WidgetGroupInput = {
  name: string;
  /** Members, or null before the count has loaded. */
  memberCount: number | null;
  streak: number;
  /** How many read today. */
  readers: number;
  /** Today's newest check-ins, any order. */
  recent: { uid: string; name: string; at: number; passage: string | null }[];
};

/** How many first names a group row lists. Large groups show the newest readers. */
export const WIDGET_NAMES = 4;

export function buildWidgetSnapshot(input: {
  today: DayKey;
  me: { uid: string; name: string; streak: Streak | null };
  checkedIn: boolean;
  groups: WidgetGroupInput[];
}): WidgetSnapshot {
  const firstName = (name: string) => name.split(/\s+/)[0] || 'Someone';
  let latest: WidgetSnapshot['latest'] = null;
  let latestAt = -1;
  const groups = input.groups.map((g) => {
    for (const r of g.recent) {
      if (r.uid !== input.me.uid && r.at > latestAt) {
        latestAt = r.at;
        latest = { name: firstName(r.name), passage: r.passage, group: g.name };
      }
    }
    return {
      name: g.name,
      read: g.readers,
      total: g.memberCount === null ? null : Math.max(g.memberCount, g.readers),
      streak: g.streak,
      readers: [...g.recent].sort((a, b) => b.at - a.at).slice(0, WIDGET_NAMES).map((r) => firstName(r.name)),
    };
  });
  return {
    day: input.today,
    myName: input.me.name,
    checkedIn: input.checkedIn,
    myStreak: liveStreak(input.me.streak, input.today),
    groups,
    latest,
  };
}
