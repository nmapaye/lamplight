export const ACTIVITY_FEED_LIMIT = 80;
export const ALL_GROUPS_FILTER = 'all' as const;

export type ActivityGroupFilter = typeof ALL_GROUPS_FILTER | string;
export type ActivityGroupOption = { id: string; name: string };

export type ActivityEntry<TCheckIn extends { uid: string; day: string }> =
  | { kind: 'group'; key: string; checkIn: TCheckIn; groupId: string; groupName: string; sortAt: number }
  | { kind: 'friend'; key: string; checkIn: TCheckIn; sortAt: number };

/** Only keep a selected group while the filter controls are available. */
export function resolveActivityGroupFilter(
  selected: ActivityGroupFilter,
  groups: readonly ActivityGroupOption[],
): ActivityGroupFilter {
  if (groups.length < 2 || selected === ALL_GROUPS_FILTER) return ALL_GROUPS_FILTER;
  return groups.some((g) => g.id === selected) ? selected : ALL_GROUPS_FILTER;
}

/** Selects `target`, or resets to `all` when tapping the already-active group filter. */
export function toggleActivityGroupFilter(
  current: ActivityGroupFilter,
  target: ActivityGroupFilter,
): ActivityGroupFilter {
  if (target === ALL_GROUPS_FILTER || current === target) return ALL_GROUPS_FILTER;
  return target;
}

/**
 * Filters and sorts recent Activity entries without changing backend queries.
 * In `all` mode, cross-group check-ins by the same person on the same day are deduplicated
 * (first seen wins) alongside outside-friend entries. In single-group mode, entries for that
 * group are kept even if the same check-in also appeared in another group.
 */
export function filterActivityEntries<TCheckIn extends { uid: string; day: string }>(
  entries: readonly ActivityEntry<TCheckIn>[],
  filter: ActivityGroupFilter,
  maxItems = ACTIVITY_FEED_LIMIT,
): ActivityEntry<TCheckIn>[] {
  const seen = new Set<string>();
  const out: ActivityEntry<TCheckIn>[] = [];

  for (const entry of entries) {
    if (filter === ALL_GROUPS_FILTER) {
      if (entry.kind === 'group') {
        const who = `${entry.checkIn.uid}_${entry.checkIn.day}`;
        if (seen.has(who)) continue;
        seen.add(who);
      }
      out.push(entry);
    } else if (entry.kind === 'group' && entry.groupId === filter) {
      const who = `${entry.checkIn.uid}_${entry.checkIn.day}`;
      if (seen.has(who)) continue;
      seen.add(who);
      out.push(entry);
    }
  }

  out.sort((a, b) => b.sortAt - a.sortAt);
  return out.slice(0, maxItems);
}
