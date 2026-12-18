import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { watchDays, type ReadersByDay } from './backend/days.ts';
import { groupDayCompletion, groupDayMissed, joinPoints, type GroupDayCompletion } from './domain/completion.ts';
import { addDays, addMonths, monthGrid, monthOf, type DayKey, type MonthKey } from './domain/dates.ts';
import { namesSentence } from './domain/groups.ts';
import { MonthCalendar } from './MonthCalendar.tsx';
import { WeekCircles } from './progress.tsx';
import { useGroupToday, useReady } from './session.tsx';
import { gradients, linearGradient, marks, palette, radius, space } from './theme.ts';
import { T, styles } from './ui.tsx';

type Pick = (day: DayKey, progress: GroupDayCompletion) => void;

/** The most names one line of the legend lists before counting the rest. */
const NAMED = 3;

export function GroupWeek({ groupId, firstDay, days, byDay, total, today, onPick }: {
  groupId: string;
  /** The day the group was made, or null until the server has it. */
  firstDay: DayKey | null;
  days: readonly DayKey[];
  byDay: Readonly<ReadersByDay>;
  total: number;
  today: DayKey;
  onPick?: Pick;
}) {
  const { me } = useReady();
  const { periods, ready } = useGroupToday(groupId);
  const values = Object.fromEntries(days.map((day) => [day, groupDayCompletion(periods, byDay[day] ?? [], day, me, total)]));
  return (
    <WeekCircles
      id={`week:${groupId}`}
      ready={ready}
      days={days}
      today={today}
      shareOf={(day) => values[day].share}
      mineOf={(day) => values[day].mine}
      missedOf={(day) => groupDayMissed(values[day], day, today, firstDay)}
      onPick={onPick ? (day) => onPick(day, values[day]) : undefined}
    />
  );
}

/** What a line in the calendar means. */
function LegendRow({ dotted, children }: { dotted?: boolean; children: string }) {
  return (
    <View style={[styles.row, { gap: space.sm }]}>
      {dotted ? (
        <View style={{ width: marks.line, gap: 2 }}>
          {[0, 1, 2].map((i) => <View key={i} style={{ width: marks.line, height: marks.line, borderRadius: radius.round, backgroundColor: palette.hollowStroke }} />)}
        </View>
      ) : (
        <View style={{ width: marks.line, height: 14, borderRadius: radius.round, backgroundColor: palette.complete, backgroundImage: linearGradient(gradients.complete, 180) }} />
      )}
      <T variant="caption" color="textSecondary" style={{ flex: 1 }}>{children}</T>
    </View>
  );
}

export function GroupCalendar({ groupId, firstDay, total, style, onPick }: {
  groupId: string;
  /** The day the group was made, or null until the server has it. */
  firstDay: DayKey | null;
  total: number;
  style?: StyleProp<ViewStyle>;
  onPick?: Pick;
}) {
  const { db, me, today, nameOf, photoOf, loadProfiles } = useReady();
  const [month, setMonth] = useState<MonthKey>(() => monthOf(today));
  const [shown, setShown] = useState<{ month: MonthKey; byDay: ReadersByDay } | null>(null);
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const { periods, ready } = useGroupToday(groupId);

  useEffect(
    () => watchDays(db, groupId, first, (byDay) => setShown({ month, byDay }), () => setShown({ month, byDay: {} }), last),
    [db, groupId, month, first, last],
  );

  const joined = joinPoints(periods, firstDay, first, last);
  const joinedKey = joined.flatMap((j) => j.uids).join(',');
  useEffect(() => {
    if (joinedKey) loadProfiles(joinedKey.split(','));
  }, [joinedKey, loadProfiles]);
  const calledBy = (uid: string) => (uid === me ? 'You' : nameOf(uid).split(/\s+/)[0]);

  const loaded = shown?.month === month;
  const byDay = loaded ? shown.byDay : {};
  const values = Object.fromEntries(monthGrid(month).flatMap((row) => row.flatMap((day) =>
    day ? [[day, groupDayCompletion(periods, byDay[day] ?? [], day, me, total)]] : [],
  )));
  const progressOf = (day: DayKey) => values[day];
  const startsHere = firstDay !== null && firstDay >= first && firstDay <= last;
  return (
    <MonthCalendar
      id={`cal:${groupId}`}
      ready={ready && loaded}
      title="Group calendar"
      month={month}
      onMonth={setMonth}
      today={today}
      startDay={firstDay}
      startLabel="STARTED"
      joins={joined.map(({ day, uids }) => ({ day, people: uids.map((uid) => ({ uid, name: nameOf(uid), photo: photoOf(uid) })) }))}
      shareOf={(day) => progressOf(day).share}
      mineOf={(day) => progressOf(day).mine}
      missedOf={(day) => loaded && groupDayMissed(progressOf(day), day, today, firstDay)}
      describe={(day) => { const progress = progressOf(day); return day > today ? 'upcoming' : `${progress.readers.length} of ${progress.total} done`; }}
      onPick={onPick ? (day) => onPick(day, progressOf(day)) : undefined}
      style={style}
    >
      {startsHere || joined.length > 0 ? (
        <View style={{ marginTop: space.md, gap: space.xs }}>
          {startsHere ? <LegendRow>Group started</LegendRow> : null}
          {joined.map(({ day, uids }) => (
            <LegendRow key={day} dotted>{`${namesSentence(uids.map(calledBy), NAMED)} joined (counted from here)`}</LegendRow>
          ))}
        </View>
      ) : null}
    </MonthCalendar>
  );
}
