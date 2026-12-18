// How rings, dots and bars move: once each time the app is opened and when their values change
// (src/domain/shown.ts keeps track), with one ease-out curve. Reduce Motion skips all of it.
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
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

// The launch screen covers the app until it has faded out; until then no screen counts as in
// view. Starting as the fade began hid most of the first animation behind it.
let launchCovering = true;
const coverListeners = new Set<() => void>();

/** Called once the launch screen has faded out, or when it won't show. */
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

/** Whether the screen this is on is the one in front. */
function useFocused(): boolean {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused;
}

/**
 * Whether things can animate here: the screen is in front and the launch screen is gone. Values
 * that change while it isn't wait, so you see them move when you're back. With Reduce Motion
 * nothing moves, so it doesn't wait for the launch screen and shows everything formed behind it.
 */
export function useInView(): boolean {
  const focused = useFocused();
  const covered = useSyncExternalStore(subscribeCover, () => launchCovering);
  const reduce = useReduceMotion();
  return focused && (!covered || reduce);
}

let loggedAt = 0;

/** Called when a quiet time is saved, so Main can play its sequence when you're back. */
export function noteLogged(): void {
  loggedAt = Date.now();
}

/** How long after logging a change counts as part of it. */
const LOG_FRESH_MS = 6_000;

/**
 * A value as shown: it holds while another screen is in front and catches up when you're back,
 * after `motion.logBars` when you've just logged a quiet time (so your groups move after your
 * own ring), else at once. `key` must change whenever anything drawn from the value does.
 */
export function useHeld<T>(value: T, key: (v: T) => string): T {
  const focused = useFocused();
  const [held, setHeld] = useState(value);
  const wanted = key(value);
  const have = key(held);
  useEffect(() => {
    if (!focused || wanted === have) return;
    const timer = setTimeout(() => setHeld(value), Date.now() - loggedAt < LOG_FRESH_MS ? motion.logBars : 0);
    return () => clearTimeout(timer);
    // `wanted` and `have` stand for `value` and `held`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, wanted, have]);
  return held;
}

/** An Animated timing with the app's curve. */
export function timing(value: Animated.Value, toValue: number, duration: number, options: { delay?: number; native?: boolean } = {}) {
  return Animated.timing(value, { toValue, duration, delay: options.delay ?? 0, easing: ease, useNativeDriver: options.native ?? true });
}
