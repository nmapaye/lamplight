import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookProgress, chaptersOf, decodeChapters, encodeChapters, longestRun, readingTotals } from '../src/domain/reading.ts';
import { monthInsights, weeklyReport } from '../src/domain/insights.ts';
import { addDays, addMonths, dayKey, parseDayKey, daysBetween, isDayKey, monthGrid, monthOf, relativeDay, weekOf } from '../src/domain/dates.ts';
import { extendStreak, liveStreak, milestoneAt, streakFromDays } from '../src/domain/streaks.ts';
import { CODE_ALPHABET, generateCode, isValidCode, inviteLink, normalizeCode, parseInvite } from '../src/domain/codes.ts';
import { isValidUsername, normalizeUsername, suggestUsername, usernameProblem } from '../src/domain/usernames.ts';
import {
  canManage,
  cleanDescription,
  cleanGroupName,
  initials,
  namesSentence,
  newMembers,
  pairId,
  shownGroupIds,
  togglePin,
  weekInsights,
  weekTally,
} from '../src/domain/groups.ts';
import { BOOKS, chapterCount, formatPassage, formatPassages, hasPassage, makePassage, nextPassage, tapRange, verseCount } from '../src/domain/passages.ts';
import { PLAN_PRESETS, planChapters, planEndDay, planFromPreset, planStatus, readingForDayNumber } from '../src/domain/plans.ts';
import { reminderDays, formatTime, parseTime, weeklyRecap } from '../src/domain/reminders.ts';
import { buildWidgetSnapshot } from '../src/domain/widget.ts';

test('day keys', () => {
  assert.equal(dayKey(new Date(2026, 11, 6, 23, 59)), '2026-12-06');
  assert.equal(dayKey(parseDayKey('2026-03-08')), '2026-03-08');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.ok(isDayKey('2026-02-28'));
  assert.ok(!isDayKey('2026-02-30'));
  assert.ok(!isDayKey('26-2-3'));
  // Weeks run Sunday to Saturday.
  assert.deepEqual(weekOf('2026-12-09'), [
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12',
  ]);
  assert.equal(weekOf('2026-12-13')[0], '2026-12-13');
  assert.equal(weekOf('2026-12-14')[0], '2026-12-13');
  assert.equal(relativeDay('2026-12-06', '2026-12-06'), 'Today');
  assert.equal(relativeDay('2026-12-05', '2026-12-06'), 'Yesterday');
  assert.equal(relativeDay('2026-12-02', '2026-12-06'), 'Wednesday');
  assert.equal(relativeDay('2026-11-20', '2026-12-06'), 'Nov 20');
});

test('months lay out as calendar rows, Sunday first', () => {
  assert.equal(monthOf('2026-12-12'), '2026-12');
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(addMonths('2026-03', -14), '2025-01');
  // 1 December 2026 is a Tuesday.
  const december = monthGrid('2026-12');
  assert.equal(december.length, 5);
  assert.deepEqual(december[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.deepEqual(december[4], ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null]);
  // 1 November 2026 is a Sunday: it opens the first row.
  assert.deepEqual(monthGrid('2026-11')[0], ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
  assert.ok(december.every((row) => row.length === 7));
  assert.equal(monthGrid('2028-02').flat().filter(Boolean).length, 29);
  assert.equal(monthGrid('2026-02').flat().filter(Boolean).length, 28);
});

test('lifetime reading: chapters round-trip through the bitmap, books count when finished', () => {
  const jude = chaptersOf([{ book: 'Jude', from: 1, to: 1 }]);
  const john = chaptersOf([{ book: 'John', from: 1, to: 3 }, { book: 'Nowhere', from: 1, to: 2 }]);
  assert.equal(jude.length, 1);
  assert.equal(john.length, 3);
  const read = new Set([...jude, ...john]);
  const hex = encodeChapters(read);
  assert.ok(hex.length <= 300, 'fits the rule on the stats document');
  assert.deepEqual([...decodeChapters(hex)].sort((a, b) => a - b), [...read].sort((a, b) => a - b));
  assert.deepEqual(decodeChapters(encodeChapters([])), new Set());
  const totals = readingTotals(read);
  assert.equal(totals.chapters, 4);
  assert.equal(totals.books, 1, 'Jude has one chapter, so it is read; John is not');
  assert.equal(totals.share, 4 / 1189);
  assert.deepEqual(bookProgress(read, 'John'), { read: 3, total: 21 });
  // The whole Bible.
  const all = new Set(BOOKS.flatMap((b) => chaptersOf([{ book: b.name, from: 1, to: b.chapters }])));
  assert.deepEqual(readingTotals(all), { chapters: 1189, books: 66, share: 1 });
});

test('the longest run of days in a row', () => {
  assert.equal(longestRun([]), 0);
  assert.equal(longestRun(['2026-12-01']), 1);
  assert.equal(longestRun(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-05']), 3);
  assert.equal(longestRun(['2026-12-31', '2027-01-01']), 2);
});

test('month insights count days and books from check-ins', () => {
  const insights = monthInsights([
    { day: '2026-12-01', passages: [{ book: 'John', from: 1, to: 1 }, { book: 'Psalms', from: 23, to: 23 }] },
    { day: '2026-12-02', passages: [{ book: 'John', from: 2, to: 2 }] },
    { day: '2026-12-03', passages: [] },
    { day: '2026-11-30', passages: [{ book: 'Genesis', from: 1, to: 1 }] },
  ], '2026-12');
  assert.equal(insights.days, 3);
  assert.deepEqual(insights.books, [{ book: 'Psalms', days: 1 }, { book: 'John', days: 2 }]);
  assert.deepEqual(monthInsights([], '2026-12'), { days: 0, books: [] });
});

test('weekly report counts days per week, oldest first, ending this week', () => {
  // 2026-12-12 is a Saturday; its week starts Sunday 2026-12-06.
  const report = weeklyReport(['2026-12-12', '2026-12-08', '2026-12-08', '2026-12-05', '2026-11-29', '2026-11-01'], '2026-12-12', 3);
  assert.deepEqual(report, [
    { start: '2026-11-22', days: 0 },
    { start: '2026-11-29', days: 2 },
    { start: '2026-12-06', days: 2 },
  ]);
});

test('day keys hold across the spring daylight-saving change', () => {
  // 2027-03-14 is the US change; adding days must not skip or repeat a date.
  const days = Array.from({ length: 4 }, (_, i) => addDays('2027-03-13', i));
  assert.deepEqual(days, ['2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16']);
});

test('streaks extend, hold through today, and reset after a missed day', () => {
  let s = extendStreak(null, '2026-12-01');
  assert.deepEqual(s, { count: 1, lastDay: '2026-12-01' });
  s = extendStreak(s, '2026-12-02');
  s = extendStreak(s, '2026-12-02');
  assert.equal(s.count, 2);
  assert.equal(liveStreak(s, '2026-12-02'), 2);
  assert.equal(liveStreak(s, '2026-12-03'), 2, 'still alive the next day until it ends');
  assert.equal(liveStreak(s, '2026-12-04'), 0);
  assert.deepEqual(extendStreak(s, '2026-12-04'), { count: 1, lastDay: '2026-12-04' });
  assert.deepEqual(extendStreak(s, '2026-11-30'), s, 'an older day leaves the streak alone');
  assert.equal(streakFromDays(['2026-12-04', '2026-12-05'], '2026-12-06'), 2);
  assert.equal(streakFromDays(['2026-12-04', '2026-12-05', '2026-12-06'], '2026-12-06'), 3);
  assert.equal(streakFromDays(['2026-12-03'], '2026-12-06'), 0);
});

test('codes use an unambiguous alphabet and parse from links', () => {
  for (const ch of '01OIL') assert.ok(!CODE_ALPHABET.includes(ch));
  let seed = 0;
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 200; i += 1) assert.ok(isValidCode(generateCode(rand)));
  assert.equal(normalizeCode(' abc-234 '), 'ABC234');
  assert.deepEqual(parseInvite('lamplight://join/abc234'), { kind: 'group', code: 'ABC234' });
  assert.deepEqual(parseInvite(inviteLink('friend', 'XYZ789')), { kind: 'friend', code: 'XYZ789' });
  assert.deepEqual(parseInvite('xyz 789'), { kind: null, code: 'XYZ789' });
  assert.equal(parseInvite('hello'), null);
  assert.equal(parseInvite('ABC10O'), null);
});

test('group names, descriptions and new members', () => {
  assert.equal(cleanGroupName('  Morning   readers  '), 'Morning readers');
  assert.equal(cleanGroupName('x'.repeat(60)).length, 40);
  assert.equal(cleanDescription('  Daily   reading\n\n\n\nand prayer '), 'Daily reading\n\nand prayer');
  assert.equal(cleanDescription('x'.repeat(400)).length, 300);
  assert.deepEqual(newMembers(['a', 'b'], ['b', 'c', 'c', 'd']), ['c', 'd']);
});

test('week insights for a large group', () => {
  const week = weekOf('2026-12-09');
  const counts = { [week[0]]: 200, [week[1]]: 400, [week[2]]: 100 };
  const { perDay, average, best } = weekInsights(counts, 400, week, week[2]);
  assert.deepEqual(perDay.map((d) => d.readers), [200, 400, 100, 0, 0, 0, 0]);
  assert.deepEqual(perDay.map((d) => d.future), [false, false, false, true, true, true, true]);
  assert.equal(perDay[1].share, 1);
  assert.equal(average, (0.5 + 1 + 0.25) / 3);
  assert.equal(best, 400);
});

test('the week tally counts days each person read', () => {
  const week = weekOf('2026-12-09');
  const days = {
    [week[0]]: ['ana', 'ben'],
    [week[1]]: ['ana'],
    [week[3]]: ['cy', 'ana', 'ben'],
    '2026-12-14': ['ana'],
  };
  assert.deepEqual(weekTally(days, week), [
    { uid: 'ana', days: 3 },
    { uid: 'ben', days: 2 },
    { uid: 'cy', days: 1 },
  ]);
  assert.deepEqual(weekTally({}, week), []);
});

test('owners and admins manage a group', () => {
  assert.ok(canManage({ me: 'o', ownerId: 'o', role: null }));
  assert.ok(canManage({ me: 'a', ownerId: 'o', role: 'admin' }));
  assert.ok(!canManage({ me: 'm', ownerId: 'o', role: 'member' }));
});

test('reading plans split chapters evenly across the days', () => {
  for (const preset of PLAN_PRESETS) {
    const plan = planFromPreset(preset, '2027-01-01');
    let total = 0;
    for (let n = 1; n <= plan.days; n += 1) {
      const reading = readingForDayNumber(plan, n);
      assert.ok(reading.length > 0, `${preset.key} day ${n} has a reading`);
      total += chapterCount(reading);
    }
    assert.equal(total, planChapters(plan), `${preset.key} covers every chapter once`);
  }
  const year = planFromPreset(PLAN_PRESETS[0], '2027-01-01');
  assert.equal(planChapters(year), 1189);
  assert.equal(planEndDay(year), '2027-12-31');
  assert.equal(formatPassages(readingForDayNumber(year, 1)), 'Genesis 1–3');
  assert.deepEqual(readingForDayNumber(year, 0), []);
  assert.deepEqual(planStatus(year, '2026-12-30'), { kind: 'upcoming', startsIn: 2 });
  assert.equal(planStatus(year, '2027-01-01').kind, 'active');
  assert.deepEqual(planStatus(year, '2028-01-01'), { kind: 'finished' });
});

test('milestones, weekly recap and verse of the day', () => {
  assert.equal(milestoneAt(7), 7);
  assert.equal(milestoneAt(8), null);
  // Thursday 10 December 2026: the recap goes out Sunday the 13th.
  const recap = weeklyRecap('2026-12-10', 9 * 60, ['2026-12-07', '2026-12-08', '2026-12-06']);
  assert.equal(recap.day, '2026-12-13');
  assert.equal(recap.read, 3);
  // Sunday before recap time still reviews the week that ended Saturday.
  assert.equal(weeklyRecap('2026-12-13', 9 * 60, ['2026-12-12', '2026-12-13']).read, 1);
  assert.equal(weeklyRecap('2026-12-13', 20 * 60, []).day, '2026-12-20');
});

test('names, initials and pair ids', () => {
  assert.equal(pairId('b', 'a'), 'a_b');
  assert.equal(pairId('a', 'b'), 'a_b');
  assert.throws(() => pairId('a', 'a'));
  assert.equal(namesSentence(['Ana']), 'Ana');
  assert.equal(namesSentence(['Ana', 'Ben']), 'Ana and Ben');
  assert.equal(namesSentence(['Ana', 'Ben', 'Cy']), 'Ana, Ben and 1 other');
  assert.equal(namesSentence(['Ana', 'Ben', 'Cy', 'Di', 'Ed']), 'Ana, Ben and 3 others');
  assert.equal(initials('nathan mapaye'), 'NM');
  assert.equal(initials('David'), 'D');
  assert.equal(initials('  '), '?');
});

test('passages', () => {
  assert.equal(BOOKS.length, 66);
  assert.equal(BOOKS.reduce((n, b) => n + b.chapters, 0), 1189);
  // Every book has its own tile name, short enough for five tiles across.
  assert.equal(new Set(BOOKS.map((b) => b.short)).size, 66);
  assert.ok(BOOKS.every((b) => b.short.length >= 2 && b.short.length <= 7));
  assert.deepEqual(
    [BOOKS[0].short, BOOKS[38].short, BOOKS[39].short, BOOKS[65].short],
    ['Gen', 'Mal', 'Matt', 'Rev'],
  );
  assert.equal(BOOKS.filter((b) => b.testament === 'OT').length, 39);
  // Chapter picker: one tap, a second tap makes a range either way, a third starts over.
  assert.deepEqual(tapRange(null, 3), { from: 3, to: 3 });
  assert.deepEqual(tapRange({ from: 3, to: 3 }, 5), { from: 3, to: 5 });
  assert.deepEqual(tapRange({ from: 5, to: 5 }, 2), { from: 2, to: 5 });
  assert.equal(tapRange({ from: 3, to: 3 }, 3), null);
  assert.deepEqual(tapRange({ from: 3, to: 5 }, 4), { from: 4, to: 4 });
  assert.deepEqual(makePassage('genesis', 5, 3), { book: 'Genesis', from: 3, to: 5 });
  assert.deepEqual(makePassage('Jude', 4), { book: 'Jude', from: 1, to: 1 });
  assert.equal(makePassage('Hezekiah', 1), null);
  assert.equal(formatPassage({ book: 'Genesis', from: 3, to: 3 }), 'Genesis 3');
  assert.equal(formatPassage({ book: 'Genesis', from: 3, to: 5 }), 'Genesis 3–5');
  assert.equal(formatPassage({ book: 'Jude', from: 1, to: 1 }), 'Jude');
  assert.deepEqual(nextPassage({ book: 'Genesis', from: 49, to: 50 }), { book: 'Exodus', from: 1, to: 1 });
  assert.deepEqual(nextPassage({ book: 'Revelation', from: 22, to: 22 }), { book: 'Genesis', from: 1, to: 1 });
});

test('passages can name verses inside one chapter', () => {
  assert.equal(verseCount('John', 3), 36);
  assert.equal(verseCount('Psalms', 119), 176);
  assert.equal(verseCount('John', 22), 0);
  assert.deepEqual(makePassage('john', 3, 3, { from: 21, to: 16 }), { book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } });
  // Verses past the end are clamped; all of a chapter is just the chapter; ranges of chapters drop verses.
  assert.deepEqual(makePassage('John', 3, 3, { from: 30, to: 99 }), { book: 'John', from: 3, to: 3, verses: { from: 30, to: 36 } });
  assert.deepEqual(makePassage('John', 3, 3, { from: 1, to: 36 }), { book: 'John', from: 3, to: 3 });
  assert.deepEqual(makePassage('John', 3, 4, { from: 1, to: 5 }), { book: 'John', from: 3, to: 4 });
  assert.equal(formatPassage({ book: 'John', from: 3, to: 3, verses: { from: 16, to: 16 } }), 'John 3:16');
  assert.equal(formatPassage({ book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } }), 'John 3:16–21');
  assert.equal(formatPassage({ book: 'Jude', from: 1, to: 1, verses: { from: 3, to: 4 } }), 'Jude 1:3–4');
  // A whole chapter covers its verses; verses don't cover the whole chapter.
  const verses = { book: 'John', from: 3, to: 3, verses: { from: 16, to: 21 } };
  assert.ok(hasPassage([{ book: 'John', from: 2, to: 4 }], verses));
  assert.ok(hasPassage([verses], { ...verses, verses: { from: 17, to: 18 } }));
  assert.ok(!hasPassage([verses], { book: 'John', from: 3, to: 3 }));
  assert.ok(!hasPassage([verses], { ...verses, verses: { from: 20, to: 22 } }));
  // Next after some verses is the rest of the chapter, then the next chapter.
  assert.deepEqual(nextPassage(verses), { book: 'John', from: 3, to: 3, verses: { from: 22, to: 36 } });
  assert.deepEqual(nextPassage({ ...verses, verses: { from: 30, to: 36 } }), { book: 'John', from: 4, to: 4 });
});

test('reminders skip checked-in days and a passed time today', () => {
  assert.deepEqual(parseTime('7:05'), { hour: 7, minute: 5 });
  assert.equal(formatTime('13:30'), '1:30 PM');
  assert.equal(formatTime('00:00'), '12:00 AM');
  const days = reminderDays({
    today: '2026-12-06',
    nowMinutes: 9 * 60,
    time: '08:00',
    checkedInDays: new Set(['2026-12-08']),
  });
  assert.equal(days[0], '2026-12-07');
  assert.ok(!days.includes('2026-12-08'));
  assert.equal(days.length, 12);
  const early = reminderDays({ today: '2026-12-06', nowMinutes: 7 * 60, time: '08:00', checkedInDays: new Set() });
  assert.equal(early[0], '2026-12-06');
  assert.equal(early.length, 14);
  const done = reminderDays({ today: '2026-12-06', nowMinutes: 7 * 60, time: '08:00', checkedInDays: new Set(['2026-12-06']) });
  assert.equal(done[0], '2026-12-07');
});

test('widget snapshot for a large group', () => {
  const recent = [
    { uid: 'u0', name: 'Person0 Last', at: 60, passage: 'John 1' },
    { uid: 'u3', name: 'Person3 Last', at: 30, passage: 'Genesis 3' },
    { uid: 'u1', name: 'Person1 Last', at: 10, passage: null },
    { uid: 'u5', name: 'Person5 Last', at: 20, passage: null },
    { uid: 'u7', name: 'Person7 Last', at: 40, passage: null },
  ];
  const snap = buildWidgetSnapshot({
    today: '2026-12-06',
    me: { uid: 'u0', name: 'Person0 Last', streak: { count: 4, lastDay: '2026-12-05' } },
    checkedIn: true,
    groups: [
      { name: 'Challenge', memberCount: 300, streak: 9, readers: 120, recent },
      { name: 'Loading', memberCount: null, streak: 0, readers: 2, recent: [] },
    ],
  });
  assert.equal(snap.myStreak, 4);
  assert.deepEqual(snap.groups[0], {
    name: 'Challenge',
    read: 120,
    total: 300,
    streak: 9,
    readers: ['Person0', 'Person7', 'Person3', 'Person5'],
  });
  // Before the count loads, the total is unknown and the widget shows only the readers.
  assert.equal(snap.groups[1].total, null);
  // Your own check-in is not "who just read".
  assert.deepEqual(snap.latest, { name: 'Person7', passage: null, group: 'Challenge' });
});

test('Main shows every group up to three, then your pins or the most recently active', () => {
  assert.deepEqual(shownGroupIds([], null), []);
  assert.deepEqual(shownGroupIds(['a', 'b'], ['b']), ['a', 'b']);
  assert.deepEqual(shownGroupIds(['a', 'b', 'c'], []), ['a', 'b', 'c']);
  // Past three: the three most recently active until you pin.
  assert.deepEqual(shownGroupIds(['d', 'a', 'c', 'b'], null), ['d', 'a', 'c']);
  // Your pins in the order you pinned them, leaving out groups you've left.
  assert.deepEqual(shownGroupIds(['d', 'a', 'c', 'b'], ['b', 'gone', 'a']), ['b', 'a']);
  assert.deepEqual(shownGroupIds(['d', 'a', 'c', 'b'], []), []);
});

test('a fourth pin is refused until one is unpinned', () => {
  assert.deepEqual(togglePin(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.equal(togglePin(['a', 'b', 'c'], 'd'), 'full');
  assert.deepEqual(togglePin(['a', 'b', 'c'], 'b'), ['a', 'c']);
  assert.deepEqual(togglePin(['a', 'c'], 'd'), ['a', 'c', 'd']);
});

test('usernames are 3 to 20 lowercase letters, numbers, underscores and single inner periods', () => {
  assert.equal(normalizeUsername('  @Priya.R '), 'priya.r');
  for (const ok of ['abc', 'priya_r', 'p.r.2026', 'a'.repeat(20), '_x_']) assert.ok(isValidUsername(ok), ok);
  for (const bad of ['ab', 'a'.repeat(21), 'has space', 'émile', 'dash-name', '.lead', 'trail.', 'two..dots', 'Upper']) {
    assert.ok(!isValidUsername(bad), bad);
  }
  assert.equal(usernameProblem('ab'), 'Use at least 3 characters.');
  assert.equal(usernameProblem('two..dots'), 'A period goes between other characters, one at a time.');
});

test('a username is suggested from a name', () => {
  assert.equal(suggestUsername('Mary Ann'), 'mary.ann');
  assert.equal(suggestUsername('  Émile  '), 'emile');
  assert.equal(suggestUsername("O'Neil - Jr"), 'oneil.jr');
  assert.equal(suggestUsername('Christopher Alexander Smith'), 'christopher.alexande');
  assert.equal(suggestUsername('Jo'), 'jo');
  assert.ok(isValidUsername(suggestUsername('Priya')));
});
