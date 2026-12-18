// Your QT days as a month of circles on Main: done days with amber rings.
// Tap a day you read to see it under the calendar.
import { useEffect, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { router } from 'expo-router';
import { checkInsBetween } from './backend/checkins.ts';
import type { CheckIn } from './backend/types.ts';
import { PassagePills } from './components.tsx';
import { addDays, addMonths, dayKey, monthOf, parseDayKey, type DayKey, type MonthKey } from './domain/dates.ts';
import { myDayMissed } from './domain/completion.ts';
import { MonthCalendar } from './MonthCalendar.tsx';
import { MY_CHECKIN_DAYS, useReady } from './session.tsx';
import { palette, space } from './theme.ts';
import { warmRingPhotos } from './thumbs.ts';
import { CheckInPhotos } from './CheckInPhotos.tsx';
import { Button, T } from './ui.tsx';

/**
 * Your Day 1: the day your account was made, in your time zone. When the app was first opened
 * isn't recorded. Days before it can't be missed.
 */
export function useMyFirstDay(): DayKey | null {
  const { profile } = useReady();
  const made = profile?.createdAt?.toDate();
  return made ? dayKey(made) : null;
}

const longDate = (day: DayKey) => parseDayKey(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

export function QtCalendar({ heading = 'Your QT calendar', style }: { heading?: string; style?: StyleProp<ViewStyle> } = {}) {
  const { db, me, today, myCheckIns, checkInsReady } = useReady();
  const firstDay = useMyFirstDay();
  const [month, setMonth] = useState<MonthKey>(() => monthOf(today));
  const [older, setOlder] = useState<Record<MonthKey, CheckIn[] | 'failed' | undefined>>({});
  const [selected, setSelected] = useState<DayKey | null>(null);

  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  // Recent days stay live in the session; months before that are read once when shown.
  const needsLoad = first < addDays(today, -MY_CHECKIN_DAYS);
  const fetched = older[month];

  useEffect(() => {
    if (!needsLoad || fetched) return;
    let live = true;
    checkInsBetween(db, me, first, last).then(
      (items) => { if (live) setOlder((o) => ({ ...o, [month]: items })); },
      () => { if (live) setOlder((o) => ({ ...o, [month]: 'failed' })); },
    );
    return () => { live = false; };
  }, [db, me, month, first, last, needsLoad, fetched]);

  const source = needsLoad ? (Array.isArray(fetched) ? fetched : []) : myCheckIns;
  const byDay = new Map(source.filter((c) => c.day >= first && c.day <= last).map((c) => [c.day, c] as const));
  const ready = needsLoad ? Array.isArray(fetched) : checkInsReady;
  // Ring photos for the month shown, then the one before it, so going back finds them made.
  const warmKey = `${month}/${source.length}`;
  useEffect(() => {
    warmRingPhotos(db, [...byDay.values()]);
    const previous = `${addMonths(month, -1)}-`;
    warmRingPhotos(db, myCheckIns.filter((c) => c.day.startsWith(previous)));
    // `warmKey` stands for the days.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, warmKey]);
  const picked = selected ? byDay.get(selected) ?? null : null;
  const summary =
    needsLoad && !fetched ? 'Loading…'
      : fetched === 'failed' ? 'Couldn’t load this month.'
        : byDay.size === 0 ? undefined
          : `${byDay.size} ${byDay.size === 1 ? 'day' : 'days'}`;

  return (
    <MonthCalendar
      id="cal:me"
      ready={ready}
      startDay={firstDay}
      startLabel="DAY 1"
      title={heading}
      month={month}
      onMonth={(m) => {
        setMonth(m);
        setSelected(null);
      }}
      today={today}
      shareOf={(day) => (byDay.has(day) ? 1 : 0)}
      missedOf={(day) => ready && myDayMissed(day, today, byDay.has(day), firstDay)}
      photoOf={(day) => { const c = byDay.get(day); return c ? { db, checkIn: c } : null; }}
      describe={(day) => (byDay.has(day) ? 'done' : myDayMissed(day, today, false, firstDay) ? 'missed' : 'not done')}
      summary={summary}
      style={style}
      onPick={(day) => {
        if (byDay.has(day)) setSelected(day === selected ? null : day);
        else if (day === today) router.push('/check-in');
      }}
    >
      {fetched === 'failed' ? <Button label="Try again" kind="quiet" onPress={() => setOlder((o) => ({ ...o, [month]: undefined }))} /> : null}

      {picked ? (
        <View style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border, gap: space.sm }}>
          <T variant="bodyStrong">{longDate(picked.day)}</T>
          <CheckInPhotos checkIn={picked} height={200} full />
          {picked.passages.length ? <PassagePills passages={picked.passages} /> : null}
          {picked.note ? <T color="textSecondary">{picked.note}</T> : null}
        </View>
      ) : null}

      <Button label="History" kind="quiet" onPress={() => router.push('/history')} style={{ marginTop: space.sm }} />
    </MonthCalendar>
  );
}
