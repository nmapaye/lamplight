// How rings, dots and bars move: once per visit to a screen and when their values change, with
// one ease-out curve. Reduce Motion skips all of it.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { motion } from './theme.ts';

export const ease = Easing.bezier(...motion.curve);

/** How long a ring waits to draw in, by its place in a row or grid. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(0, index) * motion.stagger, motion.staggerMax);
}

let reduceMotion = false;
const reduceListeners = new Set<() => void>();
function setReduceMotion(on: boolean) {
  reduceMotion = on;
  reduceListeners.forEach((l) => l());
}
const reduceMotionKnown = AccessibilityInfo.isReduceMotionEnabled().then((on) => {
  setReduceMotion(on);
  return on;
}, () => false);

/** The Reduce Motion setting, once the system has said it (at launch it isn't known straight away). */
export function whenReduceMotionKnown(): Promise<boolean> {
  return reduceMotionKnown.then(() => reduceMotion);
}
AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);

function subscribeReduceMotion(listener: () => void) {
  reduceListeners.add(listener);
  return () => {
    reduceListeners.delete(listener);
  };
}

/** Whether the system's Reduce Motion setting is on. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribeReduceMotion, () => reduceMotion);
}

// The launch screen covers the app until it fades; until then no screen counts as in view, so
// rings draw in as the app appears rather than behind it.
let launchCovering = true;
const coverListeners = new Set<() => void>();

/** Called as the launch screen starts to fade, or when it won't show. */
export function uncoverLaunch(): void {
  if (!launchCovering) return;
  launchCovering = false;
  coverListeners.forEach((l) => l());
}

function subscribeCover(listener: () => void) {
  coverListeners.add(listener);
  return () => {
    coverListeners.delete(listener);
  };
}

/**
 * Counts visits to the screen this is on: it goes up each time the screen comes into view, and is
 * null while the screen is out of view, so values that change meanwhile wait for the next visit.
 */
export function useVisit(): number | null {
  const covered = useSyncExternalStore(subscribeCover, () => launchCovering);
  const [visit, setVisit] = useState(0);
  const [inView, setInView] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setVisit((v) => v + 1);
      setInView(true);
      return () => setInView(false);
    }, []),
  );
  return inView && !covered && visit > 0 ? visit : null;
}

let loggedAt = 0;

/** Called when a quiet time is saved, so Main can play its sequence when you're back. */
export function noteLogged(): void {
  loggedAt = Date.now();
}

/**
 * A value as shown: it holds while the screen is out of view, and catches up at the next visit,
 * after `motion.logBars` when you've just logged a quiet time (so your groups move after your
 * own ring), else at once. While in view it follows straight away.
 */
export function useHeld<T>(value: T, key: (v: T) => string): T {
  const visit = useVisit();
  const [shown, setShown] = useState(value);
  // The visit in which the shown value last caught up.
  const caughtUp = useRef<number | null>(null);
  const wanted = key(value);
  const have = key(shown);
  useEffect(() => {
    if (visit === null) return;
    if (wanted === have) {
      caughtUp.current = visit;
      return;
    }
    const fresh = caughtUp.current !== null && caughtUp.current !== visit;
    const wait = fresh && Date.now() - loggedAt < 6_000 ? motion.logBars : 0;
    const timer = setTimeout(() => {
      caughtUp.current = visit;
      setShown(value);
    }, wait);
    return () => clearTimeout(timer);
    // `wanted` and `have` stand for `value` and `shown`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit, wanted, have]);
  return shown;
}

/** An Animated timing with the app's curve. */
export function timing(value: Animated.Value, toValue: number, duration: number, options: { delay?: number; native?: boolean } = {}) {
  return Animated.timing(value, { toValue, duration, delay: options.delay ?? 0, easing: ease, useNativeDriver: options.native ?? true });
}
