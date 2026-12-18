// Your own profile's numbers: lifetime totals, your reading through the Bible, and a weekly report.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { countMyCheckIns, refreshMyStreak } from './backend/checkins.ts';
import { parseDayKey } from './domain/dates.ts';
import { weeklyReport } from './domain/insights.ts';
import { BOOKS } from './domain/passages.ts';
import { readingTotals } from './domain/reading.ts';
import { liveStreak } from './domain/streaks.ts';
import { ProgressBar, Stat } from './progress.tsx';
import { useReady } from './session.tsx';
import { palette, radius, space } from './theme.ts';
import { Card, CardTitle, T, styles } from './ui.tsx';

/** Weeks in the report. Your last 60 days of QTs are already on the phone, which covers them. */
const WEEKS = 8;
const BAR_HEIGHT = 96;

export function ProfileStats() {
  const { db, me, profile, today, myCheckIns, myStats } = useReady();
  const [total, setTotal] = useState<number | null>(null);

  // Counted again each time the page opens, so a new QT shows.
  useFocusEffect(
    useCallback(() => {
      countMyCheckIns(db, me).then(setTotal).catch(() => setTotal(null));
    }, [db, me]),
  );

  // Lifetime reading is counted when you log. If it never has been, count it now from your QTs.
  useEffect(() => {
    if (myStats) return;
    const timer = setTimeout(() => refreshMyStreak(db, me, today).catch(() => undefined), 1500);
    return () => clearTimeout(timer);
  }, [db, me, today, myStats]);

  const current = liveStreak(profile?.streak, today);
  const longest = Math.max(myStats?.longestStreak ?? 0, current);
  const reading = readingTotals(myStats?.chapters ?? new Set());
  const report = weeklyReport(myCheckIns.map((c) => c.day), today, WEEKS);
  const label = (day: string) => parseDayKey(day).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });

  return (
    <>
      <Card style={{ marginTop: space.xl }}>
        <CardTitle>Lifetime</CardTitle>
        <View style={styles.row}>
          <Stat value={total === null ? '–' : String(total)} label={total === 1 ? 'day with QT' : 'days with QT'} />
          <Stat value={String(longest)} label="longest streak" />
          <Stat value={String(current)} label="current streak" leaf />
        </View>
      </Card>

      <Card>
        <CardTitle>Reading</CardTitle>
        <View style={styles.row}>
          <Stat value={`${reading.books}`} label={`of ${BOOKS.length} books`} />
          <Stat value={String(reading.chapters)} label={reading.chapters === 1 ? 'chapter read' : 'chapters read'} />
        </View>
        <ProgressBar share={reading.share} style={{ marginTop: space.lg }} />
      </Card>

      <Card>
        <CardTitle>Weekly report</CardTitle>
        <View style={[styles.row, { alignItems: 'flex-end', gap: space.sm }]}>
          {report.map((w, i) => {
            const current = i === report.length - 1;
            return (
              <View key={w.start} style={{ flex: 1, alignItems: 'center', gap: space.xs }} accessible accessibilityLabel={`Week of ${label(w.start)}: ${w.days} of 7 days`}>
                <T variant="caption" color="textSecondary">{w.days}</T>
                <View style={{ width: '100%', height: BAR_HEIGHT, justifyContent: 'flex-end', backgroundColor: palette.track, borderRadius: radius.bar, overflow: 'hidden' }}>
                  <View style={{ height: `${Math.round((w.days / 7) * 100)}%`, borderRadius: radius.bar, backgroundColor: current ? palette.completeSoft : palette.complete }} />
                </View>
                <T variant="caption" color="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {label(w.start)}
                </T>
              </View>
            );
          })}
        </View>
      </Card>
    </>
  );
}
