import type { DayKey } from './dates.ts';
import { liveStreak, type Streak } from './streaks.ts';

/** What the home-screen and lock-screen widgets show. Written as JSON into the shared app group. */
export type WidgetSnapshot = {
  day: DayKey;
  myName: string;
  checkedIn: boolean;
  myStreak: number;
  groups: { name: string; read: number; total: number; streak: number; readers: string[] }[];
  /** Newest check-in from someone else today, for the "who just read" widget. */
  latest: { name: string; passage: string | null; group: string } | null;
};

export type WidgetGroupInput = {
  name: string;
  memberIds: string[];
  streak: Streak | null;
  todayReaders: { uid: string; at: number; passage: string | null }[];
};

export function buildWidgetSnapshot(input: {
  today: DayKey;
  me: { uid: string; name: string; streak: Streak | null };
  checkedIn: boolean;
  groups: WidgetGroupInput[];
  names: Record<string, string>;
}): WidgetSnapshot {
  const firstName = (uid: string) => (input.names[uid] ?? 'Someone').split(/\s+/)[0];
  let latest: WidgetSnapshot['latest'] = null;
  let latestAt = -1;
  const groups = input.groups.map((g) => {
    const readers = g.todayReaders.filter((r) => g.memberIds.includes(r.uid));
    for (const r of readers) {
      if (r.uid !== input.me.uid && r.at > latestAt) {
        latestAt = r.at;
        latest = { name: firstName(r.uid), passage: r.passage, group: g.name };
      }
    }
    return {
      name: g.name,
      read: readers.length,
      total: g.memberIds.length,
      streak: liveStreak(g.streak, input.today),
      readers: readers.sort((a, b) => a.at - b.at).map((r) => firstName(r.uid)),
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
