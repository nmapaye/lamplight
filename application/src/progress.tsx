import { useEffect, useId, useRef, useState } from 'react';
import { Animated, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, FeGaussianBlur, Filter, G, LinearGradient, Stop } from 'react-native-svg';
import type { Firestore } from 'firebase/firestore';
import type { CheckIn } from './backend/types.ts';
import { partDotTone } from './domain/completion.ts';
import { shortWeekday, parseDayKey } from './domain/dates.ts';
import { groupColorIndex } from './domain/groups.ts';
import { staggerDelay, timing, useReduceMotion, useVisit } from './motion.ts';
import { useRingPhoto } from './ringPhotos.ts';
import { Avatar, Icon, T, styles } from './ui.tsx';
import { completion, futureOpacity, gradients, groupColors, linearGradient, motion, palette, radius, sizes, space } from './theme.ts';

const clamp = (share: number) => Math.max(0, Math.min(1, share));

/** A face's ring describes today's status, with a page-colored gap inside. */
export function StatusAvatar({ name, photo, done, size = 40 }: {
  name: string;
  photo?: string | null;
  done: boolean;
  size?: number;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${name}, ${done ? 'done' : 'not done'}`}
      style={{ padding: sizes.ring, borderRadius: radius.round, backgroundColor: done ? palette.dotGold : palette.statusGray, backgroundImage: done ? linearGradient(gradients.amber) : undefined }}
    >
      <View style={{ padding: sizes.ringGap, borderRadius: radius.round, backgroundColor: palette.background }}>
        <Avatar name={name} size={size} photo={photo} />
      </View>
    </View>
  );
}

export function Streak({ count, size = 'md', label, personalBest }: {
  count: number;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  personalBest?: boolean;
}) {
  const icon = size === 'sm' ? completion.dayText : size === 'md' ? 18 : 22;
  return (
    <View style={[styles.row, { gap: 3 }]} accessible accessibilityLabel={`${count}-day streak${label ? ` ${label}` : ''}${personalBest ? ', personal best' : ''}`}>
      <Icon name="leaf.fill" size={icon} color="accent" />
      <T
        variant={size === 'sm' ? 'captionStrong' : size === 'md' ? 'bodyStrong' : 'heading'}
        color={personalBest ? 'fruitText' : 'textPrimary'}
        style={size === 'sm' ? { fontSize: completion.dayText } : undefined}
      >{count}</T>
    </View>
  );
}

/** A number over what it counts, for rows of totals. */
export function Stat({ value, label, leaf }: { value: string; label: string; leaf?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={[styles.row, { gap: space.xs }]}>
        {leaf ? <Icon name="leaf.fill" size={20} color="accent" /> : null}
        <T variant="number">{value}</T>
      </View>
      <T variant="caption" color="textSecondary" align="center">{label}</T>
    </View>
  );
}

/** A group's picture, or its initials. */
export function GroupAvatar({ id, name, photo, size = 44 }: { id: string; name: string; photo?: string | null; size?: number }) {
  return <Avatar name={name} size={size} photo={photo} fill={groupColors[groupColorIndex(id, groupColors.length)]} />;
}

/** Reading progress, independent of quiet-time completion. */
export function ProgressBar({ share, style }: { share: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ height: sizes.bar, borderRadius: radius.bar, backgroundColor: palette.track, overflow: 'hidden' }, style]}>
      <View style={{ width: `${clamp(share) * 100}%`, height: '100%', borderRadius: radius.bar, backgroundColor: palette.complete }} />
    </View>
  );
}

/** Your dot's three looks, stacked: hollow until you log, then green, cross-fading to gold. */
function DotFace({ mine, gold, size }: { mine: boolean; gold: Animated.Value; size: number }) {
  const round = { position: 'absolute' as const, width: size, height: size, borderRadius: radius.round };
  return (
    <View style={{ width: size, height: size }}>
      {mine ? (
        <>
          <View style={[round, { backgroundColor: palette.dotGreen }]} />
          <Animated.View style={[round, { backgroundColor: palette.dotGold, opacity: gold }]} />
        </>
      ) : (
        <View style={[round, { backgroundColor: palette.surface, borderWidth: completion.dotStroke, borderColor: palette.hollowStroke }]} />
      )}
    </View>
  );
}

/** A flat indication of whether you personally logged a quiet time. */
export function PartDot({ mine, full, size }: { mine: boolean; full: boolean; size: number }) {
  const gold = useState(() => new Animated.Value(partDotTone(mine, full) === 'gold' ? 1 : 0))[0];
  useEffect(() => {
    gold.setValue(partDotTone(mine, full) === 'gold' ? 1 : 0);
  }, [gold, mine, full]);
  return <View accessible={false}><DotFace mine={mine} gold={gold} size={size} /></View>;
}

/**
 * Your dot, moving: it scales in once its arc or bar settles, and turns from green to gold with a
 * cross-fade. `appear` and `gold` run on the UI thread.
 */
function MovingDot({ mine, size, appear, gold }: { mine: boolean; size: number; appear: Animated.Value; gold: Animated.Value }) {
  return (
    <Animated.View accessible={false} style={{ opacity: appear, transform: [{ scale: appear }] }}>
      <DotFace mine={mine} gold={gold} size={size} />
    </Animated.View>
  );
}

/** A value's animations: what it last showed, and whether it has shown anything yet. */
type Shown = { visit: number | null; value: number; mine: boolean | undefined; ever: boolean; dotIn: boolean };

/**
 * Moves a ring or bar to `target`: drawing in from empty at each visit to the screen (after
 * `delay`), and from where it was when the value changes. Closing to full fades amber in, and
 * when that just happened (not on arriving at a full one) the glow swells once.
 */
function useProgressMotion({ target, mine, delay, still }: { target: number; mine: boolean | undefined; delay: number; still: boolean }) {
  const visit = useVisit();
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0)); // JS-driven: SVG strokes and widths
  const [amberArc] = useState(() => new Animated.Value(target === 1 ? 1 : 0)); // JS-driven, in SVG
  const [amber] = useState(() => new Animated.Value(0));
  const [swell] = useState(() => new Animated.Value(0));
  const [dot] = useState(() => new Animated.Value(0));
  const [gold] = useState(() => new Animated.Value(0));
  const key = `${visit}:${target}:${mine}`;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const shown = useRef<Shown>({ visit: null, value: 0, mine, ever: false, dotIn: false });
  const running = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    // Out of view, everything holds until the next visit.
    if (visit === null) return;
    const before = shown.current;
    const fresh = before.visit !== visit;
    // Reduce Motion turning on mid-animation still snaps everything to where it ends.
    if (!fresh && before.value === target && before.mine === mine && !reduce) return;
    running.current?.stop();
    // A dot whose scale-in was cut short by a newer value still needs it.
    const dotIn = fresh || before.mine !== mine || !before.dotIn;
    shown.current = { visit, value: target, mine, ever: true, dotIn: !dotIn };
    const full = target === 1;
    const goldTone = full && mine === true ? 1 : 0;
    if (reduce || still) {
      progress.setValue(still ? 0 : target);
      amberArc.setValue(full ? 1 : 0);
      amber.setValue(full && !still ? 1 : 0);
      swell.setValue(0);
      dot.setValue(1);
      gold.setValue(goldTone);
      shown.current.dotIn = true;
      return;
    }
    // A value that reached full while you watched, or while you were away, swells; one that was
    // already full when the screen first showed it doesn't.
    const justClosed = full && before.ever && before.value < 1;
    const from = fresh ? 0 : before.value;
    progress.setValue(from);
    amberArc.setValue(full && !justClosed ? 1 : 0);
    if (fresh) {
      amber.setValue(0);
      gold.setValue(0);
    }
    if (dotIn) dot.setValue(0);
    const wait = fresh ? delay : 0;
    const steps: Animated.CompositeAnimation[] = [
      Animated.parallel([
        timing(progress, target, motion.draw, { delay: wait, native: false }),
        ...(full ? [] : [timing(amber, 0, motion.fade, { delay: wait }), timing(gold, 0, motion.dotTone, { delay: wait })]),
      ]),
    ];
    if (full) {
      steps.push(Animated.parallel([
        timing(amber, 1, motion.amber),
        timing(gold, goldTone, motion.dotTone),
        ...(dotIn ? [timing(dot, 1, motion.dot)] : []),
      ]));
      if (justClosed) {
        steps.push(Animated.sequence([
          timing(swell, 1, motion.swell * 0.4),
          timing(swell, 0, motion.swell * 0.6),
        ]));
      }
    } else if (dotIn) {
      steps.push(timing(dot, 1, motion.dot));
    }
    const run = Animated.sequence(steps);
    running.current = run;
    const done = `${visit}:${target}:${mine}`;
    run.start(({ finished }) => {
      if (!finished) return;
      shown.current.dotIn = true;
      setSettledKey(done);
    });
  }, [visit, target, mine, reduce, still, delay, progress, amberArc, amber, swell, dot, gold]);

  useEffect(() => () => running.current?.stop(), []);

  return { progress, amberArc, amber, swell, dot, gold, settled: settledKey === key || reduce || still, reduce, inView: visit !== null };
}

export function GroupProgressBar({ share, mine }: { share: number; mine: boolean }) {
  const amount = clamp(share);
  const full = amount === 1;
  const { progress, amber, swell, dot, gold } = useProgressMotion({ target: amount, mine, delay: 0, still: false });
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const fill = { position: 'absolute' as const, top: 0, bottom: 0, left: 0, width, borderRadius: radius.round };
  return (
    <View style={[styles.row, { gap: space.sm }]} accessible accessibilityLabel={mine ? 'You did your part' : 'You haven’t logged for this group'}>
      <View style={{ width: completion.barDot, height: completion.barDot }}>
        <MovingDot mine={mine} size={completion.barDot} appear={dot} gold={gold} />
      </View>
      <View style={{ flex: 1, height: sizes.groupBar, borderRadius: radius.round, backgroundColor: palette.track }}>
        <Animated.View style={[fill, { backgroundColor: palette.dotGreen, backgroundImage: linearGradient(gradients.complete, 90) }]} />
        {full ? (
          <>
            <Animated.View style={[fill, { width: '100%', opacity: swell, backgroundColor: palette.dotGold, boxShadow: completion.amberGlowSwell }]} />
            <Animated.View style={[fill, { width: '100%', opacity: amber, backgroundColor: palette.dotGold, backgroundImage: linearGradient(gradients.amber, 90), boxShadow: completion.amberGlow }]} />
          </>
        ) : null}
      </View>
    </View>
  );
}

/** Text that cross-fades when it changes, such as a group's "X of N". */
export function ChangingText({ text, ...props }: { text: string } & Omit<React.ComponentProps<typeof T>, 'children'>) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(text);
  const [opacity] = useState(() => new Animated.Value(1));
  // Fade the old text out, then swap; a newer text arriving meanwhile takes over the fade.
  useEffect(() => {
    if (reduce || text === shown) return;
    let live = true;
    timing(opacity, 0, motion.count / 2).start(() => {
      if (live) setShown(text);
    });
    return () => {
      live = false;
    };
  }, [text, shown, reduce, opacity]);
  useEffect(() => {
    timing(opacity, 1, motion.count / 2).start();
  }, [shown, opacity]);
  return <Animated.View style={{ opacity: reduce ? 1 : opacity }}><T {...props}>{reduce ? text : shown}</T></Animated.View>;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** A done day's photo, for your own rings. */
export type RingPhoto = { db: Firestore; checkIn: CheckIn };

/**
 * One day as a ring. Done: closed amber. Missed: dashed, never moving. Today, not done: the track,
 * darker so it shows on the Today capsule. Future: the track, faded. A group ring has your
 * contribution dot in its center; your own done days show their first photo there instead.
 */
export function DayRing({ share, mine, size, today = false, future = false, missed = false, photo, index = 0 }: {
  share: number;
  mine?: boolean;
  size: number;
  today?: boolean;
  future?: boolean;
  /** A past day with nothing done. */
  missed?: boolean;
  photo?: RingPhoto | null;
  /** Its place in a row or grid, for drawing in one after another. */
  index?: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const amount = future ? 0 : clamp(share);
  const full = amount === 1;
  const isMissed = missed && !future && amount === 0;
  const still = future || isMissed;
  const { progress, amberArc, amber, swell, dot, gold, settled, reduce, inView } = useProgressMotion({ target: amount, mine, delay: staggerDelay(index), still });

  const center = size / 2;
  const arcRadius = size * completion.ringRadius;
  const calendar = size <= completion.calendarSize;
  const strokeWidth = calendar ? completion.calendarStroke : completion.ringStroke;
  const length = 2 * Math.PI * arcRadius;
  const scale = size / completion.ringSize;
  const bleed = completion.amberBlur * 3;
  const canvas = size + 2 * bleed;
  const layer = { position: 'absolute' as const, top: -bleed, left: -bleed, width: canvas, height: canvas };
  const viewBox = `${-bleed} ${-bleed} ${canvas} ${canvas}`;
  const stops = (colors: readonly string[]) => colors.map((color, i) => <Stop key={color} offset={i / (colors.length - 1)} stopColor={color} />);
  const arc = {
    cx: center,
    cy: center,
    r: arcRadius,
    strokeWidth,
    strokeLinecap: 'round' as const,
    fill: 'none',
    strokeDasharray: `${length} ${length}`,
    strokeDashoffset: progress.interpolate({ inputRange: [0, 1], outputRange: [length, 0] }),
  };
  const shows = progress.interpolate({ inputRange: [0, 0.005, 1], outputRange: [0, 1, 1] });

  const photoSize = Math.max(0, 2 * (arcRadius - strokeWidth / 2 - completion.photoInset));
  const thumb = useRingPhoto(photo?.db ?? null, full && mine === undefined ? photo?.checkIn : null, photoSize);
  const photoIn = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    // Leaving the screen keeps the photo as it is; the next visit draws the ring, then fades it in.
    if (!inView) return;
    if (!thumb || !settled) {
      photoIn.setValue(0);
      return;
    }
    if (reduce) photoIn.setValue(1);
    else timing(photoIn, 1, motion.photo).start();
  }, [thumb, settled, reduce, inView, photoIn]);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity: future ? futureOpacity : 1 }}>
      <Svg width={canvas} height={canvas} viewBox={viewBox} style={layer} accessible={false}>
        <Defs>
          {/* Drawn turned a quarter back so it starts at 12 o'clock; the gradient turns with it. */}
          <LinearGradient id={`day-fill-${id}`} x1={size} y1={0} x2={0} y2={size} gradientUnits="userSpaceOnUse">{stops(gradients.complete)}</LinearGradient>
          <LinearGradient id={`day-gold-${id}`} x1={size} y1={0} x2={0} y2={size} gradientUnits="userSpaceOnUse">{stops(gradients.amber)}</LinearGradient>
        </Defs>
        {isMissed ? (
          <Circle
            cx={center}
            cy={center}
            r={arcRadius}
            stroke={palette.missedStroke}
            strokeWidth={calendar ? completion.missedCalendarStroke : completion.missedStroke}
            strokeDasharray={`${completion.missedDash * scale} ${completion.missedGap * scale}`}
            strokeLinecap="round"
            fill="none"
          />
        ) : (
          <Circle cx={center} cy={center} r={arcRadius} stroke={today ? palette.todayTrack : palette.track} strokeWidth={strokeWidth} fill="none" />
        )}
        {!still ? (
          <G rotation={-90} origin={`${center}, ${center}`}>
            <AnimatedCircle {...arc} stroke={`url(#day-fill-${id})`} strokeOpacity={shows} />
            {/* A ring arriving full draws in amber; one closing now draws green and turns amber after. */}
            <AnimatedCircle {...arc} stroke={`url(#day-gold-${id})`} strokeOpacity={Animated.multiply(shows, amberArc)} />
          </G>
        ) : null}
      </Svg>
      {full && !still ? (
        <>
          {/* The swell: a glow twice as wide fades in and out over the normal one. */}
          <Animated.View style={[layer, { opacity: swell }]} pointerEvents="none">
            <Svg width={canvas} height={canvas} viewBox={viewBox} accessible={false}>
              <Defs>
                <Filter id={`day-swell-${id}`} x="-50%" y="-50%" width="200%" height="200%"><FeGaussianBlur stdDeviation={completion.amberBlur} /></Filter>
              </Defs>
              <Circle cx={center} cy={center} r={arcRadius} stroke={completion.amberGlowColor} opacity={completion.amberGlowOpacity} strokeWidth={strokeWidth * 2} fill="none" filter={`url(#day-swell-${id})`} />
            </Svg>
          </Animated.View>
          <Animated.View style={[layer, { opacity: amber }]} pointerEvents="none">
            <Svg width={canvas} height={canvas} viewBox={viewBox} accessible={false}>
              <Defs>
                <LinearGradient id={`day-amber-${id}`} x1={0} y1={0} x2={size} y2={size} gradientUnits="userSpaceOnUse">{stops(gradients.amber)}</LinearGradient>
                <Filter id={`day-glow-${id}`} x="-25%" y="-25%" width="150%" height="150%"><FeGaussianBlur stdDeviation={completion.amberBlur / 2} /></Filter>
              </Defs>
              <Circle cx={center} cy={center} r={arcRadius} stroke={completion.amberGlowColor} opacity={completion.amberGlowOpacity} strokeWidth={strokeWidth} fill="none" filter={`url(#day-glow-${id})`} />
              <Circle cx={center} cy={center} r={arcRadius} stroke={`url(#day-amber-${id})`} strokeWidth={strokeWidth} fill="none" />
            </Svg>
          </Animated.View>
        </>
      ) : null}
      {thumb && photoSize > 0 ? (
        <Animated.Image
          source={{ uri: thumb }}
          resizeMode="cover"
          accessible={false}
          style={{ position: 'absolute', width: photoSize, height: photoSize, borderRadius: photoSize / 2, opacity: photoIn }}
        />
      ) : null}
      {!future && mine !== undefined ? (
        still ? <PartDot mine={mine} full={full} size={completion.ringDot} /> : <MovingDot mine={mine} size={completion.ringDot} appear={dot} gold={gold} />
      ) : null}
    </View>
  );
}

/** The common label, tap target and Today capsule, used in both calendars and weeks. */
export function DayCell({ label, today, future, share, mine, missed, photo, index, size, calendar, onPress, description }: {
  /** Above the ring; none for today in a calendar, where the column says the weekday. */
  label: string | null;
  today: boolean;
  future: boolean;
  share: number;
  mine?: boolean;
  missed?: boolean;
  photo?: RingPhoto | null;
  index?: number;
  size: number;
  calendar?: boolean;
  onPress?: () => void;
  description: string;
}) {
  const box: ViewStyle = {
    width: '100%',
    alignItems: 'center',
    paddingTop: completion.capsulePaddingTop,
    paddingBottom: completion.capsulePaddingBottom,
    paddingHorizontal: completion.capsulePaddingX,
    borderRadius: calendar ? completion.calendarCapsuleRadius : completion.capsuleRadius,
    borderWidth: completion.capsuleBorder,
    backgroundColor: today ? palette.todayCapsuleFill : 'transparent',
    borderColor: today ? palette.todayCapsuleBorder : 'transparent',
  };
  const accessibilityLabel = today ? `Today, ${description}` : description;
  const content = (
    <>
      {label !== null ? (
        <T variant={today ? 'captionStrong' : 'caption'} color={today ? 'todayText' : 'textSecondary'} style={{ fontSize: completion.dayText }} numberOfLines={1}>
          {label}
        </T>
      ) : null}
      <DayRing share={share} mine={mine} size={size} today={today} future={future} missed={missed} photo={photo} index={index} />
    </>
  );
  return onPress && !future ? (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [box, pressed && styles.pressed]}>
      {content}
    </Pressable>
  ) : (
    <View accessible accessibilityLabel={accessibilityLabel} style={box}>{content}</View>
  );
}

export function WeekCircles({ days, today, shareOf, mineOf, missedOf, photoOf, onPick }: {
  days: readonly string[];
  today: string;
  shareOf: (day: string) => number;
  mineOf?: (day: string) => boolean;
  /** A past day with nothing done. */
  missedOf?: (day: string) => boolean;
  /** Your done day's photo, for your own rings. */
  photoOf?: (day: string) => RingPhoto | null;
  onPick?: (day: string) => void;
}) {
  const [width, setWidth] = useState(0);
  const size = Math.min(completion.ringSize, Math.floor(width / 7) - 2);
  return (
    <View style={styles.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {size > 0 ? days.map((day, index) => {
        const future = day > today;
        const share = shareOf(day);
        const mine = mineOf?.(day);
        const missed = !future && day < today && (missedOf?.(day) ?? false);
        const label = parseDayKey(day).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
        const status = future ? 'upcoming' : share >= 1 ? 'done' : share > 0 ? `${Math.round(share * 100)}% done` : missed ? 'missed' : 'not done';
        return (
          <View key={day} style={{ flex: 1 }}>
            <DayCell
              label={shortWeekday(day)}
              today={day === today}
              future={future}
              share={share}
              mine={mine}
              missed={missed}
              photo={share >= 1 ? photoOf?.(day) : null}
              index={index}
              size={size}
              onPress={onPick ? () => onPick(day) : undefined}
              description={`${label}, ${status}${!future && mine !== undefined ? (mine ? ', you did your part' : ', you haven’t logged') : ''}`}
            />
          </View>
        );
      }) : null}
    </View>
  );
}
