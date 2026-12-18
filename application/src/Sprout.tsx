// The launch screen: a seed appears, the sprout grows out of its top as one piece and the wordmark
// rises in. While the app is still loading after that, the sprout sways; once it's loaded it comes
// upright and fades into the app. Its background is the same image as the system launch screen,
// so the handoff from one to the other doesn't show. Everything moves on the UI thread.
import { useEffect, useId, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, FeGaussianBlur, Filter, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { ease, useReduceMotion, whenReduceMotionKnown } from './motion.ts';
import { fonts, hero, palette, sprout } from './theme.ts';

const BACKGROUND = require('../assets/launch-background.png');

/** From the sprout's 60-unit drawing to points. */
const pt = (units: number) => (units * sprout.size) / sprout.units;
/** The top of the seed: the sprout grows and sways around it. */
const BASE: [number, number, number] = [pt(30), pt(50), 0];
/** The middle of the seed, which it scales in around. */
const SEED_CENTER: [number, number, number] = [pt(30), pt(52.15), 0];

/** Stem and both leaves, one shape (the same as assets/icon.svg). */
const SHAPE =
  'M13.00 23.00 L13.19 24.31 L13.48 25.56 L13.84 26.72 L14.54 28.32 L15.10 29.31 L15.74 30.23 L16.45 31.07 L17.63 32.20 L18.50 32.87 L19.43 33.48 L20.42 34.02 L22.00 34.70 L23.12 35.07 L24.28 35.38 L26.10 35.73 L28.28 35.95 L28.49 36.02 L28.64 36.18 L28.70 36.40 L28.72 50.43 L28.91 50.90 L29.30 51.29 L29.77 51.48 L30.27 51.47 L30.70 51.29 L31.07 50.94 L31.21 50.68 L31.30 50.21 L31.30 31.39 L31.37 31.15 L31.57 30.98 L31.69 30.95 L33.77 30.60 L35.25 30.25 L36.63 29.84 L37.96 29.35 L39.18 28.80 L40.35 28.18 L41.93 27.13 L42.90 26.35 L43.78 25.51 L44.58 24.60 L45.62 23.14 L46.23 22.08 L46.97 20.41 L47.37 19.21 L47.81 17.33 L48.00 16.00 L46.25 15.91 L44.57 15.95 L42.98 16.10 L41.47 16.36 L40.06 16.73 L38.71 17.20 L37.46 17.76 L35.74 18.77 L34.71 19.54 L33.74 20.40 L32.87 21.32 L31.72 22.82 L31.06 23.89 L30.24 25.59 L29.60 27.39 L29.15 29.19 L28.94 29.42 L28.83 29.48 L28.59 29.50 L28.37 29.38 L27.83 28.55 L27.18 27.68 L26.44 26.87 L25.62 26.12 L24.72 25.44 L23.74 24.84 L22.11 24.07 L20.92 23.66 L19.66 23.33 L17.61 23.01 L15.39 22.89Z';
const SEED = 'M26 52.6 C26 50.4 27.8 49.4 30 49.4 C32.2 49.4 34 50.4 34 52.6 C34 54.2 32.2 54.9 30 54.9 C27.8 54.9 26 54.2 26 52.6Z';
const SEED_SHINE = 'M27.4 51.3 C28.2 50.5 29.2 50.2 30 50.2';

const drawing = { width: sprout.size, height: sprout.size, viewBox: `0 0 ${sprout.units} ${sprout.units}` };

function SproutGradient({ id }: { id: string }) {
  return (
    <Defs>
      <LinearGradient id={id} x1="0.85" y1="0" x2="0.35" y2="1">
        <Stop offset="0" stopColor={sprout.leafLight} />
        <Stop offset="0.55" stopColor={sprout.leafMid} />
        <Stop offset="1" stopColor={sprout.leafDark} />
      </LinearGradient>
    </Defs>
  );
}

/** The sprout as a still logo, `height` points tall, cropped to its shadow, leaves and seed. */
export function SproutMark({ height }: { height: number }) {
  // The drawing's 60-unit box, cropped to what's in it: x 13 to 48 (the shadow 16 to 44), y 16 to 57.
  const box = { x: 12, y: 15, width: 36, height: 43 };
  return (
    <Svg width={(height * box.width) / box.height} height={height} viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SproutGradient id="sprout-mark" />
      <Ellipse cx={30} cy={55} rx={14} ry={2.2} fill={sprout.shadow} fillOpacity={sprout.shadowOpacity} />
      <Path d={SHAPE} fill="url(#sprout-mark)" />
      <Path d={SEED} fill={sprout.seed} />
      <Path d={SEED_SHINE} fill="none" stroke="#FFFFFF" strokeOpacity={sprout.highlightOpacity} strokeWidth={0.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Upright, back, forward, upright, again and again. It starts at rest at 0°. */
function swaying(sway: Animated.Value): Animated.CompositeAnimation {
  const turn = (angle: number, share: number) =>
    Animated.timing(sway, { toValue: angle, duration: sprout.swayCycle * share, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
  return Animated.loop(Animated.sequence([turn(-sprout.swayTurn, 0.25), turn(sprout.swayTurn, 0.5), turn(0, 0.25)]));
}

type Amount = Animated.AnimatedInterpolation<number>;

/** Its children, softened by the filter `id` when there is one. */
function Soft({ id, children }: { id: string | null; children: React.ReactNode }) {
  return id ? <G filter={`url(#${id})`}>{children}</G> : <G>{children}</G>;
}

/**
 * The sprout in its seed, with its shadow. The stem and leaves turn by `sway` degrees around the
 * top of the seed; the launch screen also brings in the seed (`seed`) and grows it (`grow`, with
 * `growIn` fading it in), each from 0 to 1. `blur` softens all of it, in the drawing's units.
 */
function SproutFigure({ sway, seed, grow, growIn, blur }: { sway: Animated.Value; seed?: Amount; grow?: Amount; growIn?: Amount; blur?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const scale = grow?.interpolate({ inputRange: [0, 1], outputRange: [sprout.growFrom, 1] }) ?? 1;
  const soft = blur ? `soft-${id}` : null;
  const softly = blur ? (
    <Defs>
      <Filter id={`soft-${id}`} x="-20%" y="-20%" width="140%" height="140%"><FeGaussianBlur stdDeviation={blur} /></Filter>
    </Defs>
  ) : null;
  return (
    <View style={{ width: sprout.size, height: sprout.size }}>
      {/* Back to front: the shadow, the sprout, then the seed it grows out of. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: seed ?? 1 }]}>
        <Svg {...drawing}>
          {softly}
          <Soft id={soft}><Ellipse cx={30} cy={55} rx={14} ry={2.2} fill={sprout.shadow} fillOpacity={sprout.shadowOpacity} /></Soft>
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transformOrigin: BASE, transform: [{ rotate: sway.interpolate({ inputRange: [-10, 10], outputRange: ['-10deg', '10deg'] }) }] },
        ]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: growIn ?? 1, transformOrigin: BASE, transform: [{ scale }] }]}>
          <Svg {...drawing}>
            <SproutGradient id={`sprout-${id}`} />
            {softly}
            <Soft id={soft}><Path d={SHAPE} fill={`url(#sprout-${id})`} /></Soft>
          </Svg>
        </Animated.View>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: seed ?? 1, transformOrigin: SEED_CENTER, transform: [{ scale: seed ?? 1 }] }]}>
        <Svg {...drawing}>
          {softly}
          <Soft id={soft}>
            <Path d={SEED} fill={sprout.seed} />
            <Path d={SEED_SHINE} fill="none" stroke="#FFFFFF" strokeOpacity={sprout.highlightOpacity} strokeWidth={0.8} strokeLinecap="round" />
          </Soft>
        </Svg>
      </Animated.View>
    </View>
  );
}

/**
 * The sprout behind the top of Home, swaying in a soft white glow. It stays put while the page
 * scrolls up over it, fading and softening until it's gone. Still and upright with Reduce Motion.
 */
export function SproutHero({ scrollY }: { scrollY: Animated.Value }) {
  const reduce = useReduceMotion();
  const [sway] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      sway.setValue(0);
      return;
    }
    const run = swaying(sway);
    run.start();
    return () => run.stop();
  }, [reduce, sway]);
  const at = (outputRange: number[]) => scrollY.interpolate({ inputRange: [0, hero.fadeFrom, hero.fadeSoft, hero.fadeEnd], outputRange, extrapolate: 'clamp' });
  const center = { position: 'absolute' as const, left: 0, right: 0, top: 0, height: hero.height, alignItems: 'center' as const, justifyContent: 'center' as const };
  return (
    <View pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel="A sprout growing from a seed" style={center}>
      <Animated.View style={[center, { opacity: at([1, 1, 0.6, 0]) }]}>
        <View style={{ width: hero.glow, height: hero.glow, borderRadius: hero.glow / 2, backgroundImage: hero.glowFill }} />
      </Animated.View>
      <Animated.View style={[center, { opacity: at([1, 1, 0, 0]) }]}><SproutFigure sway={sway} /></Animated.View>
      <Animated.View style={[center, { opacity: at([0, 0, 0.6, 0]) }]}><SproutFigure sway={sway} blur={hero.blur} /></Animated.View>
    </View>
  );
}

/** When the intro is over: the wordmark is in place. */
const INTRO = sprout.wordmarkAt + sprout.wordmarkFor;
// The whole intro runs off one clock on the UI thread. Animated's `delay` waits on a JavaScript
// timer, which fires late while the app is still starting, so each step is instead a stretch of
// the clock, eased by sampling the app's curve (the native driver can't run an easing function).
const STEPS = Array.from({ length: 25 }, (_, i) => i / 24);
const EASED = STEPS.map((t) => ease(t));

/** 0 to 1 over `duration` ms from `at` ms into the intro, on the app's curve. */
function stretch(clock: Animated.Value, at: number, duration: number) {
  return clock.interpolate({ inputRange: STEPS.map((t) => at + t * duration), outputRange: EASED, extrapolate: 'clamp' });
}

export function Sprout({ ready, onShown, onDone }: {
  /** Whether the app has loaded. */
  ready: boolean;
  /** Called once this has drawn, to take down the system launch screen. */
  onShown: () => void;
  /** Called after it has faded out. */
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Milliseconds into the intro, 0 to INTRO.
  const [clock] = useState(() => new Animated.Value(0));
  const [{ seed, grow, growIn, wordmark }] = useState(() => ({
    seed: stretch(clock, sprout.seedAt, sprout.seedFor),
    grow: stretch(clock, sprout.growAt, sprout.growFor),
    growIn: stretch(clock, sprout.growAt, sprout.growFor * sprout.growFadeShare),
    wordmark: stretch(clock, sprout.wordmarkAt, sprout.wordmarkFor),
  }));
  const [sway] = useState(() => new Animated.Value(0));
  const [shown] = useState(() => new Animated.Value(1));
  const [introDone, setIntroDone] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const leaving = useRef(false);
  const readyNow = useRef(ready);
  const swayRun = useRef<Animated.CompositeAnimation | null>(null);
  const started = useRef(false);

  useEffect(() => {
    readyNow.current = ready;
  }, [ready]);

  // The intro starts once the background has drawn (so the first frame matches the system launch
  // screen) and the app has built what's behind it, or after `appWait` if it's still loading:
  // building it holds up the UI thread, which would make the first moments jump. Until then the
  // screen is the still background. With Reduce Motion the finished sprout shows straight away
  // and stays for `stillFor` before it can fade.
  useEffect(() => {
    if (!drawn || started.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
      started.current = true;
      requestAnimationFrame(() => onShown());
    };
    void whenReduceMotionKnown().then((reduce) => {
      if (cancelled || started.current) return;
      if (reduce) {
        clock.setValue(INTRO);
        show();
        setTimeout(() => setIntroDone(true), sprout.stillFor);
        return;
      }
      timer = setTimeout(() => {
        show();
        Animated.timing(clock, { toValue: INTRO, duration: INTRO, easing: Easing.linear, useNativeDriver: true }).start(() => setIntroDone(true));
        // Once grown, if still loading: upright, back, forward, upright, again and again. It starts
        // at rest at 0°, so it joins the growth without a jump, even if this timer runs late.
        setTimeout(() => {
          if (readyNow.current || leaving.current) return;
          const run = swaying(sway);
          swayRun.current = run;
          run.start();
        }, sprout.growAt + sprout.growFor);
      }, ready ? sprout.appSettle : sprout.appWait);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [drawn, ready, clock, sway, onShown]);

  // The launch timeout can remove this view before the profile arrives.
  useEffect(() => {
    leaving.current = false;
    return () => {
      leaving.current = true;
      swayRun.current?.stop();
    };
  }, []);

  // Loaded, and the intro over: come upright if swaying, then fade into the app.
  useEffect(() => {
    if (!ready || !introDone || leaving.current) return;
    leaving.current = true;
    const fade = () => {
      Animated.timing(shown, { toValue: 0, duration: sprout.fadeOut, easing: ease, useNativeDriver: true }).start(() => onDone());
    };
    const run = swayRun.current;
    if (!run) {
      fade();
      return;
    }
    run.stop();
    sway.stopAnimation((angle) => {
      const settle = 200 + (Math.abs(angle) / sprout.swayTurn) * 500;
      Animated.timing(sway, { toValue: 0, duration: settle, easing: ease, useNativeDriver: true }).start(fade);
    });
  }, [ready, introDone, shown, sway, onDone]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown, backgroundColor: palette.background }]}>
      {/* Sized to the screen: left to itself, the picture keeps its own, smaller size. */}
      <Image source={BACKGROUND} style={{ position: 'absolute', top: 0, left: 0, width, height }} resizeMode="cover" fadeDuration={0} onLoad={() => setDrawn(true)} onError={() => setDrawn(true)} />
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top, paddingBottom: insets.bottom }}
        accessible
        accessibilityLabel="Wellspring"
      >
        <SproutFigure sway={sway} seed={seed} grow={grow} growIn={growIn} />
        <Animated.Text
          style={{
            marginTop: sprout.wordmarkGap,
            fontFamily: fonts.wordmark,
            fontSize: sprout.wordmarkSize,
            color: palette.textPrimary,
            opacity: wordmark,
            transform: [{ translateY: wordmark.interpolate({ inputRange: [0, 1], outputRange: [sprout.wordmarkRise, 0] }) }],
          }}
          accessible={false}
        >
          Wellspring
        </Animated.Text>
      </View>
    </Animated.View>
  );
}
