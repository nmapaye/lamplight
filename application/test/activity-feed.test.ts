import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_FEED_LIMIT,
  ALL_GROUPS_FILTER,
  filterActivityEntries,
  resolveActivityGroupFilter,
  toggleActivityGroupFilter,
  type ActivityEntry,
} from '../src/domain/activityFeed.ts';

type SyntheticCheckIn = { id: string; uid: string; day: string };

const groupItem = (groupId: string, groupName: string, uid: string, day: string, sortAt: number): ActivityEntry<SyntheticCheckIn> => ({
  kind: 'group',
  key: `${groupId}/${uid}_${day}`,
  checkIn: { id: `${uid}_${day}`, uid, day },
  groupId,
  groupName,
  sortAt,
});

const friendItem = (uid: string, day: string, sortAt: number): ActivityEntry<SyntheticCheckIn> => ({
  kind: 'friend',
  key: `f/${uid}/${day}`,
  checkIn: { id: day, uid, day },
  sortAt,
});

test('ALL_GROUPS_FILTER deduplicates cross-group check-ins, preserves outside friends, and sorts newest first', () => {
  const entries: ActivityEntry<SyntheticCheckIn>[] = [
    groupItem('g1', 'Morning Readers', 'u1', '2026-12-06', 100),
    groupItem('g2', 'Evening Study', 'u1', '2026-12-06', 100),
    groupItem('g2', 'Evening Study', 'u2', '2026-12-06', 300),
    friendItem('u3', '2026-12-05', 200),
  ];

  const all = filterActivityEntries(entries, ALL_GROUPS_FILTER);
  assert.deepEqual(
    all.map((item) => item.key),
    ['g2/u2_2026-12-06', 'f/u3/2026-12-05', 'g1/u1_2026-12-06'],
  );
});

test('group filter shows only that group and preserves check-ins shared across multiple groups', () => {
  const entries: ActivityEntry<SyntheticCheckIn>[] = [
    groupItem('g1', 'Morning Readers', 'u1', '2026-12-06', 100),
    groupItem('g2', 'Evening Study', 'u1', '2026-12-06', 100),
    groupItem('g2', 'Evening Study', 'u2', '2026-12-05', 50),
    friendItem('u3', '2026-12-06', 250),
  ];

  const onlyG2 = filterActivityEntries(entries, 'g2');
  assert.deepEqual(
    onlyG2.map((item) => item.key),
    ['g2/u1_2026-12-06', 'g2/u2_2026-12-05'],
  );

  // An empty group yields [] while resetting back to All restores the recent feed.
  assert.deepEqual(filterActivityEntries(entries, 'g3'), []);
  assert.equal(filterActivityEntries(entries, ALL_GROUPS_FILTER).length, 3);
});

test('filterActivityEntries respects the 80-item recent feed cap', () => {
  const entries = Array.from({ length: 95 }, (_, i) =>
    groupItem('g1', 'Large Group', `u${i}`, '2026-12-06', i),
  );
  const out = filterActivityEntries(entries, ALL_GROUPS_FILTER);
  assert.equal(out.length, ACTIVITY_FEED_LIMIT);
  assert.equal(out[0].sortAt, 94);
  assert.equal(out[out.length - 1].sortAt, 15);
});

test('resolveActivityGroupFilter and toggleActivityGroupFilter handle valid, removed, and repeated taps', () => {
  const groups = [
    { id: 'g1', name: 'Morning Readers' },
    { id: 'g2', name: 'Evening Study' },
  ];

  assert.equal(resolveActivityGroupFilter('all', groups), 'all');
  assert.equal(resolveActivityGroupFilter('g2', groups), 'g2');
  assert.equal(resolveActivityGroupFilter('deleted-group', groups), 'all');
  assert.equal(resolveActivityGroupFilter('g1', []), 'all');

  assert.equal(toggleActivityGroupFilter('all', 'g1'), 'g1');
  assert.equal(toggleActivityGroupFilter('g1', 'g2'), 'g2');
  assert.equal(toggleActivityGroupFilter('g2', 'g2'), 'all');
  assert.equal(toggleActivityGroupFilter('g2', 'all'), 'all');
});

test('when only the selected group remains, the hidden filter cannot conceal outside friends', () => {
  const groups = [{ id: 'g1', name: 'Morning Readers' }];
  const filter = resolveActivityGroupFilter('g1', groups);
  assert.equal(filter, ALL_GROUPS_FILTER);
  const shared = groupItem('g1', 'Morning Readers', 'u1', '2026-12-06', 100);
  const outside = friendItem('u2', '2026-12-06', 200);
  assert.deepEqual(filterActivityEntries([shared, outside], filter), [outside, shared]);
});
