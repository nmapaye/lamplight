// The weekly report on your profile: a bar for each of the last weeks, growing up from the bottom
// the first time it shows after the app opens, and again only when a week's count changes.
import { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import { parseDayKey, type DayKey } from './domain/dates.ts';
import { lastShown, recordShown } from './domain/shown.ts';
import { timing, useInView, useReduceMotion } from './motion.ts';
import { completion, gradients, linearGradient, motion, palette, radius, space } from './theme.ts';
import { Card, CardTitle, T, styles } from './ui.tsx';

const BAR_HEIGHT = 96;

function WeekBar({ id, days, current, index, ready }: { id: string; days: number; current: boolean; index: number; ready: boolean }) {
  const inView = useInView();
  const reduce = useReduceMotion();
  const full = days >= 7;
  const share = Math.min(1, days / 7);
  const [start] = useState(() => lastShown(id));
  // How much of the bar shows, sliding up from under its bottom edge.
  const [height] = useState(() => new Animated.Value(start?.value ?? 0));
  const [glow] = useState(() => new Animated.Value(start?.value === 1 ? 1 : 0));
  const heading = useRef(start?.value ?? null);
  useEffect(() => {
    if (!inView || !ready) return;
    const before = lastShown(id);
    if (before?.value === share && heading.current === share && !reduce) return;
    recordShown(id, { value: share, mine: undefined });
    heading.current = share;
    if (reduce || before?.value === share) {
      height.setValue(share);
      glow.setValue(full ? 1 : 0);
      return;
    }
    if (!full) glow.setValue(0);
    Animated.sequence([
      timing(height, share, motion.weekBar, { delay: before ? 0 : index * motion.weekBarStagger }),
      ...(full ? [timing(glow, 1, motion.amber)] : []),
    ]).start();
  }, [id, share, full, index, inView, ready, reduce, height, glow]);
  const colors = full ? gradients.amber : current ? gradients.completeSoft : gradients.complete;
  return (
    <View style={{ width: '100%', height: BAR_HEIGHT }}>
      {full ? <Animated.View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.control / 2, backgroundColor: palette.dotGold, boxShadow: completion.amberGlow, opacity: glow }} /> : null}
      <View style={{ flex: 1, borderRadius: radius.control / 2, backgroundColor: palette.track, overflow: 'hidden' }}>
        {share > 0 ? (
          <Animated.View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: share * BAR_HEIGHT,
              borderRadius: radius.control / 2,
              backgroundColor: colors[colors.length - 1],
              backgroundImage: linearGradient(colors, 180),
              // Its own height below the bottom edge when empty, so it grows up into place.
              transform: [{ translateY: height.interpolate({ inputRange: [0, share], outputRange: [share * BAR_HEIGHT, 0], extrapolate: 'clamp' }) }],
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

export function WeeklyReport({ weeks, ready }: { weeks: readonly { start: DayKey; days: number }[]; ready: boolean }) {
  const label = (day: DayKey) => parseDayKey(day).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
  return (
    <Card>
      <CardTitle>Weekly report</CardTitle>
      <View style={[styles.row, { alignItems: 'flex-end', gap: space.sm }]}>
        {weeks.map((w, i) => (
          <View key={w.start} style={{ flex: 1, alignItems: 'center', gap: space.xs }} accessible accessibilityLabel={`Week of ${label(w.start)}: ${w.days} of 7 days`}>
            <T variant="caption" color="textSecondary">{w.days}</T>
            <WeekBar id={`report:${w.start}`} days={w.days} current={i === weeks.length - 1} index={i} ready={ready} />
            <T variant="caption" color="textSecondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{label(w.start)}</T>
          </View>
        ))}
      </View>
    </Card>
  );
}
