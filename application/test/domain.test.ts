import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayKey, parseDayKey, daysBetween, isDayKey, relativeDay, weekOf } from '../src/domain/dates.ts';
import { extendStreak, liveStreak, streakFromDays } from '../src/domain/streaks.ts';
import { CODE_ALPHABET, generateCode, isValidCode, inviteLink, normalizeCode, parseInvite } from '../src/domain/codes.ts';
import {
  MAX_GROUP_SIZE,
  cleanGroupName,
  dayStatus,
  fitToGroup,
  initials,
  namesSentence,
  pairId,
  seatsLeft,
  weekGrid,
} from '../src/domain/groups.ts';
import { BOOKS, formatPassage, makePassage, nextPassage } from '../src/domain/passages.ts';
import { reminderDays, formatTime, parseTime } from '../src/domain/reminders.ts';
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
  assert.deepEqual(weekOf('2026-12-09'), [
    '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12',
  ]);
  assert.equal(relativeDay('2026-12-06', '2026-12-06'), 'Today');
  assert.equal(relativeDay('2026-12-05', '2026-12-06'), 'Yesterday');
  assert.equal(relativeDay('2026-12-02', '2026-12-06'), 'Wednesday');
  assert.equal(relativeDay('2026-11-20', '2026-12-06'), 'Nov 20');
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

test('groups hold twelve people', () => {
  assert.equal(MAX_GROUP_SIZE, 12);
  const eleven = Array.from({ length: 11 }, (_, i) => `u${i}`);
  assert.equal(seatsLeft(11), 1);
  assert.deepEqual(fitToGroup(eleven, ['u3', 'a', 'b', 'a']), { accepted: ['a'], overflow: ['b'] });
  const twelve = [...eleven, 'a'];
  assert.deepEqual(fitToGroup(twelve, ['b']), { accepted: [], overflow: ['b'] });
  assert.equal(cleanGroupName('  Morning   readers  '), 'Morning readers');
  assert.equal(cleanGroupName('x'.repeat(60)).length, 40);
});

test('a twelve-person week grid and day status', () => {
  const members = Array.from({ length: 12 }, (_, i) => `m${i}`);
  const week = weekOf('2026-12-09');
  const marks = members.flatMap((uid, i) => week.slice(0, (i % 7) + 1).map((day) => ({ uid, day })));
  const grid = weekGrid(members, marks, week);
  assert.equal(grid.length, 12);
  assert.deepEqual(grid[0].days, [true, false, false, false, false, false, false]);
  assert.deepEqual(grid[6].days, [true, true, true, true, true, true, true]);
  const sunday = dayStatus(members, marks, week[0]);
  assert.equal(sunday.read.length, 12);
  assert.ok(sunday.everyone);
  const saturday = dayStatus(members, marks, week[6]);
  assert.deepEqual(saturday.read, ['m6']);
  assert.equal(saturday.waiting.length, 11);
  assert.ok(!saturday.everyone);
  assert.ok(!dayStatus([], [], week[0]).everyone);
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
  assert.deepEqual(makePassage('genesis', 5, 3), { book: 'Genesis', from: 3, to: 5 });
  assert.deepEqual(makePassage('Jude', 4), { book: 'Jude', from: 1, to: 1 });
  assert.equal(makePassage('Hezekiah', 1), null);
  assert.equal(formatPassage({ book: 'Genesis', from: 3, to: 3 }), 'Genesis 3');
  assert.equal(formatPassage({ book: 'Genesis', from: 3, to: 5 }), 'Genesis 3–5');
  assert.equal(formatPassage({ book: 'Jude', from: 1, to: 1 }), 'Jude');
  assert.deepEqual(nextPassage({ book: 'Genesis', from: 49, to: 50 }), { book: 'Exodus', from: 1, to: 1 });
  assert.deepEqual(nextPassage({ book: 'Revelation', from: 22, to: 22 }), { book: 'Genesis', from: 1, to: 1 });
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

test('widget snapshot for a full group', () => {
  const memberIds = Array.from({ length: 12 }, (_, i) => `u${i}`);
  const names = Object.fromEntries(memberIds.map((id, i) => [id, `Person${i} Last`]));
  const snap = buildWidgetSnapshot({
    today: '2026-12-06',
    me: { uid: 'u0', name: 'Person0 Last', streak: { count: 4, lastDay: '2026-12-05' } },
    checkedIn: false,
    groups: [
      {
        name: 'DG 26-27',
        memberIds,
        streak: { count: 9, lastDay: '2026-12-05' },
        todayReaders: [
          { uid: 'u3', at: 30, passage: 'Genesis 3' },
          { uid: 'u1', at: 10, passage: null },
          { uid: 'stranger', at: 50, passage: null },
        ],
      },
    ],
    names,
  });
  assert.equal(snap.myStreak, 4);
  assert.deepEqual(snap.groups[0], { name: 'DG 26-27', read: 2, total: 12, streak: 9, readers: ['Person1', 'Person3'] });
  assert.deepEqual(snap.latest, { name: 'Person3', passage: 'Genesis 3', group: 'DG 26-27' });
});
