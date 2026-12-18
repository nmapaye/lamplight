// A month of days as circles, Sunday first, with the month's name and arrows to the months before.
// The personal QT calendar and each group's calendar both draw with it. A line marks the day it
// started, days before that are faint dots, and a dotted line marks a day someone joined.
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { WEEK_INITIALS, addMonths, monthGrid, monthOf, parseDayKey, type DayKey, type MonthKey } from './domain/dates.ts';
import { DayCell, type RingPhoto } from './progress.tsx';
import { completion, gradients, linearGradient, marks, palette, radius, space, typography } from './theme.ts';
import { Avatar, Card, CardTitle, IconButton, T, styles } from './ui.tsx';

/** People who joined on a day, for the line before it. */
export type JoinPoint = { day: DayKey; people: { uid: string; name: string; photo: string | null }[] };

/** The line before the first day, with its label under it in the row's extra space. */
function StartLine({ label, height }: { label: string; height: number }) {
  return (
    <View pointerEvents="none" accessible={false} style={{ position: 'absolute', left: -30, top: 0, width: 60, alignItems: 'center' }}>
      <View style={{ width: marks.line, height: height - space.xs, marginTop: space.xs, borderRadius: radius.round, backgroundColor: palette.complete, backgroundImage: linearGradient(gradients.complete, 180) }} />
      <T variant="mark" color="accent" numberOfLines={1} style={{ height: marks.labelHeight }}>{label}</T>
    </View>
  );
}

/** A dotted line before the day someone joined, with their face at its top. */
function JoinLine({ people, height }: { people: JoinPoint['people']; height: number }) {
  const top = marks.avatar + 2;
  const faces = people.slice(0, 2);
  return (
    <View pointerEvents="none" accessible={false} style={{ position: 'absolute', left: -20, top: 0, width: 40, alignItems: 'center' }}>
      <View style={styles.row}>
        {faces.map((p, i) => (
          <View key={p.uid} style={{ marginLeft: i ? -marks.avatar / 2 : 0, borderRadius: radius.round, borderWidth: 1, borderColor: palette.surface }}>
            <Avatar name={p.name} size={marks.avatar} photo={p.photo} />
          </View>
        ))}
      </View>
      <Svg width={marks.line} height={height - top} accessible={false}>
        <Line x1={marks.line / 2} x2={marks.line / 2} y1={marks.line} y2={height - top - marks.line} stroke={palette.hollowStroke} strokeWidth={marks.line} strokeLinecap="round" strokeDasharray={`${marks.dash} ${marks.gap}`} />
      </Svg>
    </View>
  );
}

export function MonthCalendar({ id, ready, title, month, onMonth, today, startDay = null, startLabel, joins = [], shareOf, mineOf, missedOf, photoOf, describe, onPick, summary, style, children }: {
  /** Which calendar this is, yours or a group's, so its rings play once each time the app is opened. */
  id: string;
  /** Whether the month shown has loaded. */
  ready: boolean;
  title: string;
  month: MonthKey;
  onMonth: (month: MonthKey) => void;
  today: DayKey;
  /** The day it started, when known: a line goes before it, and the days before it are dots. */
  startDay?: DayKey | null;
  startLabel: string;
  joins?: readonly JoinPoint[];
  /** How much of a day was done, from 0 to 1. */
  shareOf: (day: DayKey) => number;
  mineOf?: (day: DayKey) => boolean;
  /** A past day with nothing done: a dashed ring. */
  missedOf?: (day: DayKey) => boolean;
  /** Your done day's photo, for your own rings. */
  photoOf?: (day: DayKey) => RingPhoto | null;
  /** A day for VoiceOver, after its date. */
  describe: (day: DayKey) => string;
  /** Tapping a day that has come; future days can't be tapped. */
  onPick?: (day: DayKey) => void;
  /** Under the month's name. */
  summary?: string;
  style?: StyleProp<ViewStyle>;
  /** Under the grid. */
  children?: React.ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const isCurrent = month >= monthOf(today);
  const size = Math.max(0, Math.min(completion.calendarSize, Math.floor(width / 7) - 2));
  const name = parseDayKey(`${month}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const cellHeight = completion.capsulePaddingTop + completion.capsulePaddingBottom + 2 * completion.capsuleBorder + typography.caption.lineHeight + size;
  return (
    <Card style={style}>
      <CardTitle>{title}</CardTitle>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <IconButton icon="chevron.left" label="Previous month" onPress={() => onMonth(addMonths(month, -1))} />
        <View style={{ alignItems: 'center' }}>
          <T variant="bodyStrong">{name}</T>
          {summary ? <T variant="caption" color="textSecondary">{summary}</T> : null}
        </View>
        <IconButton icon="chevron.right" label="Next month" disabled={isCurrent} onPress={() => onMonth(addMonths(month, 1))} />
      </View>

      <View style={[styles.row, { marginTop: space.sm }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {WEEK_INITIALS.map((d, i) => (
          <T key={i} variant="caption" color="textSecondary" align="center" style={{ flex: 1, fontSize: completion.dayText }}>{d}</T>
        ))}
      </View>
      {size > 0
        ? monthGrid(month).map((row, r) => (
            <View key={r} style={[styles.row, { alignItems: 'flex-start', marginBottom: startDay && row.includes(startDay) ? marks.labelHeight : 0 }]}>
              {row.map((day, c) => {
                if (!day) return <View key={`pad-${r}-${c}`} style={{ flex: 1 }} />;
                const share = shareOf(day);
                const before = startDay !== null && day < startDay && share === 0;
                const joined = joins.find((j) => j.day === day);
                return (
                  <View key={day} style={{ flex: 1, alignItems: 'center' }}>
                    <DayCell
                      id={`${id}:${day}`}
                      ready={ready}
                      label={String(Number(day.slice(8)))}
                      today={day === today}
                      future={day > today}
                      before={before}
                      share={share}
                      mine={mineOf?.(day)}
                      missed={day < today && (missedOf?.(day) ?? false)}
                      photo={day <= today && share >= 1 ? photoOf?.(day) : null}
                      index={r * 7 + c}
                      size={size}
                      calendar
                      onPress={onPick ? () => onPick(day) : undefined}
                      description={`${parseDayKey(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}, ${before ? 'before it started' : describe(day)}${!before && day <= today && mineOf ? (mineOf(day) ? ', you did your part' : ', you haven’t logged') : ''}`}
                    />
                    {day === startDay ? <StartLine label={startLabel} height={cellHeight} /> : null}
                    {joined ? <JoinLine people={joined.people} height={cellHeight} /> : null}
                  </View>
                );
              })}
            </View>
          ))
        : null}
      {children}
    </Card>
  );
}
