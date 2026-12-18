import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeDays, completionKey, groupDayCompletion, groupDayMissed, groupStreak, groupTotals, groupWeekPopulation, joinPoints, myDayMissed, partDotTone, type MembershipPeriod } from '../src/domain/completion.ts';

const members: MembershipPeriod[] = [
  { uid: 'me', joined: '2026-12-06', left: null },
  { uid: 'other', joined: '2026-12-01', left: '2026-12-09' },
];

test('the group denominator follows dates, not the current member count', () => {
  const later = [...members, { uid: 'new', joined: '2026-12-10', left: null }];
  assert.equal(groupDayCompletion(later, ['other'], '2026-12-05', 'me').share, 1);
  assert.equal(groupDayCompletion(later, ['other'], '2026-12-09', 'me').share, 0.5);
  assert.equal(groupDayCompletion(later, ['me', 'new'], '2026-12-10', 'me').share, 1);
});

test('each member counts from the day they joined', () => {
  const joiner: MembershipPeriod[] = [{ uid: 'owner', joined: '2026-12-01', left: null }, { uid: 'me', joined: '2026-12-15', left: null }];
  // Before joining you aren't expected, and a quiet time from then doesn't count for the group.
  const before = groupDayCompletion(joiner, ['me'], '2026-12-14', 'me');
  assert.deepEqual([before.readers, before.total, before.share, before.mine], [[], 1, 0, false]);
  assert.equal(groupDayCompletion(joiner, ['owner', 'me'], '2026-12-14', 'me').share, 1);
  // From that day you are.
  assert.equal(groupDayCompletion(joiner, ['owner'], '2026-12-15', 'me').share, 0.5);
  assert.equal(groupDayCompletion(joiner, ['owner', 'me'], '2026-12-15', 'me').share, 1);
  // Someone back after leaving counts in both stays, and one whose dates weren't kept still counts.
  const back: MembershipPeriod[] = [{ uid: 'me', joined: '2026-12-01', left: '2026-12-05' }, { uid: 'me', joined: '2026-12-15', left: null }];
  assert.equal(groupDayCompletion(back, ['me'], '2026-12-03', 'me').share, 1);
  assert.equal(groupDayCompletion(joiner, ['unknown'], '2026-12-14', 'me').total, 2);
});

test('a group’s card changes when its share does, even if the numbers on it don’t', () => {
  // Everyone has read and the member count is still loading: "2 of 2", with nothing complete yet.
  const loading = groupDayCompletion(null, ['a', 'b'], '2026-12-08', 'a');
  const loaded = groupDayCompletion(null, ['a', 'b'], '2026-12-08', 'a', 2);
  assert.deepEqual([loading.total, loading.share, loaded.total, loaded.share], [2, 0, 2, 1]);
  assert.notEqual(completionKey(loading), completionKey(loaded));
});

test('join points are the days people joined after the group was made', () => {
  const periods: MembershipPeriod[] = [
    { uid: 'owner', joined: '2026-12-01', left: null },
    { uid: 'a', joined: '2026-12-12', left: null },
    { uid: 'b', joined: '2026-12-04', left: '2026-12-09' },
    { uid: 'c', joined: '2026-12-12', left: null },
    { uid: 'later', joined: '2027-01-02', left: null },
    { uid: 'unknown', joined: null, left: null },
  ];
  assert.deepEqual(joinPoints(periods, '2026-12-01', '2026-12-01', '2026-12-31'), [
    { day: '2026-12-04', uids: ['b'] },
    { day: '2026-12-12', uids: ['a', 'c'] },
  ]);
  assert.deepEqual(joinPoints(null, '2026-12-01', '2026-12-01', '2026-12-31'), []);
});

test('a week counts its members and anyone who read, each once', () => {
  const periods = [...members, { uid: 'gone', joined: '2026-11-01', left: '2026-12-06' }, { uid: 'new', joined: '2026-12-13', left: null }];
  assert.equal(groupWeekPopulation(periods, '2026-12-06', '2026-12-12', []), 2);
  assert.equal(groupWeekPopulation(periods, '2026-12-06', '2026-12-12', ['me', 'new']), 3);
});

test('rejoining on a departure date counts the person once', () => {
  const rejoined = [...members, { uid: 'other', joined: '2026-12-09', left: null }];
  assert.equal(groupDayCompletion(rejoined, [], '2026-12-09', 'me').total, 2);
});

test('leaving stops counting that day, unless you had read', () => {
  assert.equal(groupDayCompletion(members, ['me'], '2026-12-08', 'me').share, 0.5);
  assert.equal(groupDayCompletion(members, ['me'], '2026-12-09', 'me').share, 1);
  assert.equal(groupDayCompletion(members, ['other'], '2026-12-09', 'me').share, 0.5);
});

test('without member dates a day goes by the count, and is never complete without one', () => {
  assert.equal(groupDayCompletion(null, ['a', 'b'], '2026-12-08', 'a', 2).share, 1);
  assert.equal(groupDayCompletion(null, ['a', 'b'], '2026-12-08', 'a', 3).share, 2 / 3);
  assert.equal(groupDayCompletion(null, ['a', 'b'], '2026-12-08', 'a').share, 0);
  assert.equal(groupDayCompletion(null, ['a'], '2026-12-08', 'a', 2).memberIds, null);
});

test('the group streak only counts days everyone read', () => {
  const trio: MembershipPeriod[] = ['a', 'b', 'c'].map((uid) => ({ uid, joined: '2026-12-01', left: null }));
  const all = ['a', 'b', 'c'];
  const days = { '2026-12-05': all, '2026-12-06': ['a', 'b'], '2026-12-07': all, '2026-12-08': all };
  const streak = (byDay: Record<string, string[]>, periods: MembershipPeriod[] | null = trio) => groupStreak(byDay, periods, periods?.length ?? null, '2026-12-09');
  // Two of three isn't enough: the 6th ends the run.
  assert.equal(streak(days), 2);
  // Today is open until it's over, and counts once the last person reads.
  assert.equal(streak({ ...days, '2026-12-09': ['a', 'b'] }), 2);
  assert.equal(streak({ ...days, '2026-12-09': all }), 3);
  // One person missing yesterday ends it.
  assert.equal(streak({ ...days, '2026-12-08': ['a', 'b'] }), 0);
  assert.equal(streak({ ...days, '2026-12-08': ['a', 'b'], '2026-12-09': all }), 1);
  // Many readers never make up for one who didn't.
  assert.equal(groupStreak({ '2026-12-08': Array.from({ length: 99 }, (_, i) => `p${i}`) }, null, 100, '2026-12-09'), 0);
  assert.equal(streak({}), 0);
});

test('joining, leaving and deleted accounts leave a group’s past days alone', () => {
  const all = ['a', 'b'];
  const days = { '2026-12-06': all, '2026-12-07': all, '2026-12-08': all };
  const pair: MembershipPeriod[] = all.map((uid) => ({ uid, joined: '2026-12-01', left: null }));
  const streak = (byDay: Record<string, string[]>, periods: MembershipPeriod[]) => groupStreak(byDay, periods, null, '2026-12-09');
  // Someone who joins today counts from today.
  const joined = [...pair, { uid: 'new', joined: '2026-12-09', left: null }];
  assert.equal(streak(days, joined), 3);
  assert.equal(streak({ ...days, '2026-12-09': all }, joined), 3);
  assert.equal(streak({ ...days, '2026-12-09': [...all, 'new'] }, joined), 4);
  // Someone who leaves today without reading doesn't hold the rest back.
  const left = [...pair, { uid: 'gone', joined: '2026-12-01', left: '2026-12-09' }];
  const three = Object.fromEntries(Object.entries(days).map(([day, who]) => [day, [...who, 'gone']]));
  assert.equal(streak({ ...three, '2026-12-09': all }, left), 4);
  // A deleted account takes its marks and its dates with it.
  assert.equal(streak({ ...days, '2026-12-09': all }, pair), 4);
});

test('group totals count each quiet time and each day everyone read', () => {
  const trio: MembershipPeriod[] = ['a', 'b', 'c'].map((uid) => ({ uid, joined: '2026-12-01', left: null }));
  const days = { '2026-12-01': ['a', 'b', 'c'], '2026-12-02': ['a'], '2026-12-03': [], '2026-12-04': ['a', 'b', 'c'] };
  assert.deepEqual(groupTotals(days, trio, 3), { quietTimes: 7, completeDays: 2 });
  assert.deepEqual(completeDays(days, trio, 3), ['2026-12-01', '2026-12-04']);
  assert.deepEqual(groupTotals({}, trio, 3), { quietTimes: 0, completeDays: 0 });
});

test('0%, 50% and 100% use a hollow dot when unlogged; only a full completed shape gets a gold dot', () => {
  for (const share of [0, 0.5, 1]) {
    assert.equal(partDotTone(false, share === 1), 'hollow');
    assert.equal(partDotTone(true, share === 1), share === 1 ? 'gold' : 'green');
  }
  for (const [readers, share, mine] of [
    [[], 0, false],
    [['other'], 0.5, false],
    [['me'], 0.5, true],
    [['me', 'other'], 1, true],
  ] as const) {
    const progress = groupDayCompletion(members, readers, '2026-12-08', 'me');
    assert.equal(progress.share, share);
    assert.equal(progress.mine, mine);
  }
  const beforeJoining = groupDayCompletion(members, ['other'], '2026-12-05', 'me');
  assert.equal(partDotTone(beforeJoining.mine, beforeJoining.share === 1), 'hollow');
});

test('a missed day is a past day with nothing done, and only once someone was expected', () => {
  const today = '2026-12-17';
  // Yours: past and not done, from the day your account was made.
  assert.equal(myDayMissed('2026-12-16', today, false, '2026-12-10'), true);
  assert.equal(myDayMissed('2026-12-16', today, true, '2026-12-10'), false);
  assert.equal(myDayMissed(today, today, false, '2026-12-10'), false);
  assert.equal(myDayMissed('2026-12-18', today, false, '2026-12-10'), false);
  assert.equal(myDayMissed('2026-12-09', today, false, '2026-12-10'), false);
  assert.equal(myDayMissed('2026-12-09', today, false, null), true);
  // A group's: nobody read on a past day when someone was a member.
  const founder = [{ uid: 'me', joined: '2026-12-10', left: null }];
  const made = '2026-12-10';
  assert.equal(groupDayMissed(groupDayCompletion(founder, [], '2026-12-16', 'me'), '2026-12-16', today, made), true);
  assert.equal(groupDayMissed(groupDayCompletion(founder, ['me'], '2026-12-16', 'me'), '2026-12-16', today, made), false);
  assert.equal(groupDayMissed(groupDayCompletion(founder, [], '2026-12-05', 'me'), '2026-12-05', today, made), false);
  assert.equal(groupDayMissed(groupDayCompletion(founder, [], today, 'me'), today, today, made), false);
});

test('a new group has no missed days from before it was made', () => {
  const today = '2026-12-17';
  // Member dates still loading: the count stands in, but the group didn't exist yesterday.
  const loading = groupDayCompletion(null, [], '2026-12-16', 'me', 3);
  assert.equal(groupDayMissed(loading, '2026-12-16', today, today), false);
  // Made a week ago, nobody read yesterday: missed.
  assert.equal(groupDayMissed(loading, '2026-12-16', today, '2026-12-10'), true);
  // Its creation date isn't back from the server yet: nothing is dashed.
  assert.equal(groupDayMissed(loading, '2026-12-16', today, null), false);
});
