// Your own profile's numbers: lifetime totals, this month's insights, a weekly report, and your
// reading through the Bible.
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { countMyCheckIns, refreshMyStreak } from './backend/checkins.ts';
import { monthOf } from './domain/dates.ts';
import { monthInsights, weeklyReport } from './domain/insights.ts';
import { BOOKS } from './domain/passages.ts';
import { readingTotals } from './domain/reading.ts';
import { liveStreak } from './domain/streaks.ts';
import { ProgressBar, Stat } from './progress.tsx';
import { useReady } from './session.tsx';
import { space } from './theme.ts';
import { Card, CardTitle, Chip, T, styles } from './ui.tsx';
import { WeeklyReport } from './WeeklyReport.tsx';

/** Weeks in the report. Your last 60 days of QTs are already on the phone, which covers them. */
const WEEKS = 8;

export function ProfileStats() {
  const { db, me, profile, today, myCheckIns, checkInsReady, myStats } = useReady();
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
  const insights = monthInsights(myCheckIns, monthOf(today));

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
        <CardTitle>Insights</CardTitle>
        <T variant="label">This month</T>
        <View style={[styles.row, { alignItems: 'baseline', gap: space.sm }]}>
          <T variant="number">{insights.days}</T>
          <T color="textSecondary">{insights.days === 1 ? 'day read' : 'days read'}</T>
        </View>
        {insights.books.length ? (
          <View style={[styles.row, { flexWrap: 'wrap', gap: space.xs, marginTop: space.md }]}>
            {insights.books.map((b) => <Chip key={b.book} label={b.book} />)}
          </View>
        ) : null}
      </Card>

      <WeeklyReport weeks={report} ready={checkInsReady} />

      <Card>
        <CardTitle>Reading</CardTitle>
        <View style={styles.row}>
          <Stat value={`${reading.books}`} label={`of ${BOOKS.length} books`} />
          <Stat value={String(reading.chapters)} label={reading.chapters === 1 ? 'chapter read' : 'chapters read'} />
        </View>
        <ProgressBar share={reading.share} style={{ marginTop: space.lg }} />
      </Card>
    </>
  );
}
