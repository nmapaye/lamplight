import { useEffect, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { watchDays, type ReadersByDay } from './backend/days.ts';
import { groupDayCompletion, groupDayMissed, type GroupDayCompletion } from './domain/completion.ts';
import { addDays, addMonths, monthGrid, monthOf, type DayKey, type MonthKey } from './domain/dates.ts';
import { MonthCalendar } from './MonthCalendar.tsx';
import { WeekCircles } from './progress.tsx';
import { useGroupToday, useReady } from './session.tsx';

type Pick = (day: DayKey, progress: GroupDayCompletion) => void;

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
  const { periods } = useGroupToday(groupId);
  const values = Object.fromEntries(days.map((day) => [day, groupDayCompletion(periods, byDay[day] ?? [], day, me, total)]));
  return (
    <WeekCircles
      days={days}
      today={today}
      shareOf={(day) => values[day].share}
      mineOf={(day) => values[day].mine}
      missedOf={(day) => groupDayMissed(values[day], day, today, firstDay)}
      onPick={onPick ? (day) => onPick(day, values[day]) : undefined}
    />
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
  const { db, me, today } = useReady();
  const [month, setMonth] = useState<MonthKey>(() => monthOf(today));
  const [shown, setShown] = useState<{ month: MonthKey; byDay: ReadersByDay } | null>(null);
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const { periods } = useGroupToday(groupId);

  useEffect(
    () => watchDays(db, groupId, first, (byDay) => setShown({ month, byDay }), () => setShown({ month, byDay: {} }), last),
    [db, groupId, month, first, last],
  );

  const byDay = shown?.month === month ? shown.byDay : {};
  const values = Object.fromEntries(monthGrid(month).flatMap((row) => row.flatMap((day) =>
    day ? [[day, groupDayCompletion(periods, byDay[day] ?? [], day, me, total)]] : [],
  )));
  const progressOf = (day: DayKey) => values[day];
  return (
    <MonthCalendar
      title="Group calendar"
      month={month}
      onMonth={setMonth}
      today={today}
      shareOf={(day) => progressOf(day).share}
      mineOf={(day) => progressOf(day).mine}
      missedOf={(day) => shown?.month === month && groupDayMissed(progressOf(day), day, today, firstDay)}
      describe={(day) => { const progress = progressOf(day); return day > today ? 'upcoming' : `${progress.readers.length} of ${progress.total} done`; }}
      onPick={onPick ? (day) => onPick(day, progressOf(day)) : undefined}
      style={style}
    />
  );
}
