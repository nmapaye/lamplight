// Surfaces over a page: a bottom sheet that slides up, and a pop-out that floats in the middle.
// Both are glass, frosted white where Liquid Glass isn't available, above a soft green overlay.
// Tap outside or swipe down to close.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { timing, useReduceMotion } from './motion.ts';
import { reportScroll } from './onScreen.ts';
import { margin, menuShadow, motion, palette, radius, space } from './theme.ts';
import { GlassFill, IconButton, T, liquidGlass, styles } from './ui.tsx';

const ease = Easing.out(Easing.cubic);
/** A swipe down this far, or this fast (points per ms), closes it. */
const SWIPE_DISTANCE = 90;
const SWIPE_SPEED = 0.9;
/** How far a finger moves down before a drag that began on a row becomes a swipe. */
const SWIPE_SLOP = 8;
/** The sheet sits this far in from the screen's edges. */
export const SHEET_INSET = 8;

/** Longest a sheet's closing waits for the system to say it's gone. */
const DISMISS_FALLBACK_MS = 600;

/**
 * Runs something once a sheet or pop-out has fully closed, such as opening another screen. Opening
 * a screen while the sheet is still on screen can leave its empty window over the app, taking
 * every touch. Call `after(fn)`, close the sheet, and pass `onDismiss` to it.
 */
export function useAfterClose(): { after: (fn: () => void) => void; onDismiss: () => void } {
  const pending = useRef<(() => void) | null>(null);
  const run = () => {
    const fn = pending.current;
    pending.current = null;
    fn?.();
  };
  return {
    after: (fn) => {
      pending.current = fn;
      setTimeout(run, DISMISS_FALLBACK_MS);
    },
    onDismiss: run,
  };
}

/**
 * Opening, closing and swiping down, shared by the sheet and the pop-out. Opens while `openKey`
 * is set, and again whenever it changes; closing animates, then calls `onClose`.
 */
function useSurface(openKey: unknown, onClose: () => void) {
  const [progress] = useState(() => new Animated.Value(0));
  const [drag] = useState(() => new Animated.Value(0));
  // Whether its glass is in: from when the system has shown it until it starts closing.
  const [shown, setShown] = useState(false);
  const closing = useRef(false);
  const swipe = useRef({ y: 0, lastY: 0, lastT: 0, speed: 0 });
  // How far the contents are scrolled; a swipe down while scrolled scrolls them instead.
  const scrolled = useRef(0);
  const open = openKey !== null && openKey !== undefined && openKey !== false;

  useEffect(() => {
    if (!open) return;
    closing.current = false;
    scrolled.current = 0;
    drag.setValue(0);
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: motion.sheet, easing: ease, useNativeDriver: true }).start();
  }, [open, openKey, progress, drag]);

  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    Animated.timing(progress, { toValue: 0, duration: motion.fade, easing: ease, useNativeDriver: true }).start(() => onClose());
  }, [progress, onClose]);

  // The surface takes every touch that starts on it, and a drag that began on a row once it heads
  // down. It follows the finger and closes past SWIPE_DISTANCE or SWIPE_SPEED, else settles back.
  const settle = () => Animated.timing(drag, { toValue: 0, duration: 200, easing: ease, useNativeDriver: true }).start();
  const startSwipe = (e: GestureResponderEvent) => {
    const { pageY, timestamp } = e.nativeEvent;
    swipe.current = { y: pageY, lastY: pageY, lastT: timestamp, speed: 0 };
  };
  const headsDown = (e: GestureResponderEvent) => scrolled.current <= 0 && e.nativeEvent.pageY - swipe.current.y > SWIPE_SLOP;
  const responders = {
    onStartShouldSetResponder: () => true,
    onStartShouldSetResponderCapture: (e: GestureResponderEvent) => {
      startSwipe(e);
      return false;
    },
    onMoveShouldSetResponderCapture: headsDown,
    onResponderGrant: (e: GestureResponderEvent) => {
      if (!headsDown(e)) startSwipe(e);
    },
    onResponderMove: (e: GestureResponderEvent) => {
      if (scrolled.current > 0) return;
      const { pageY, timestamp } = e.nativeEvent;
      const s = swipe.current;
      if (timestamp > s.lastT) s.speed = (pageY - s.lastY) / (timestamp - s.lastT);
      s.lastY = pageY;
      s.lastT = timestamp;
      drag.setValue(Math.max(0, pageY - s.y));
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      if (scrolled.current > 0) return settle();
      const dy = e.nativeEvent.pageY - swipe.current.y;
      if (dy > SWIPE_DISTANCE || swipe.current.speed > SWIPE_SPEED) close();
      else settle();
    },
    onResponderTerminate: settle,
  };
  return { open, progress, drag, close, scrolled, responders, shown, onShow: () => setShown(true) };
}

const CloseSurface = createContext<() => void>(() => undefined);

/** Closes the sheet this is in the way a swipe does, for a button inside it. */
export const useCloseSheet = () => useContext(CloseSurface);

/** The dimmed page behind a sheet or pop-out; tapping it closes. */
function Overlay({ progress, onPress }: { progress: Animated.Value; onPress: () => void }) {
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress, backgroundColor: palette.overlay }]}>
      <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onPress} />
    </Animated.View>
  );
}

function Grabber() {
  return <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: radius.round, marginTop: space.sm, backgroundColor: palette.statusGray }} />;
}

/** Scrolls its contents once they're taller than `tallest`, and tells the swipe how far. */
function SurfaceScroll({ tallest, scrolledRef, onEndReached, contentStyle, children }: {
  tallest: number;
  scrolledRef: React.RefObject<number>;
  onEndReached?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const [scrolls, setScrolls] = useState(false);
  return (
    <ScrollView
      scrollEnabled={scrolls}
      bounces={false}
      onContentSizeChange={(_, h) => setScrolls(h > tallest - 90)}
      scrollEventThrottle={100}
      onScroll={(e) => {
        const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
        scrolledRef.current = contentOffset.y;
        // Photos further down the sheet load as they scroll into view.
        reportScroll();
        if (onEndReached && contentOffset.y + layoutMeasurement.height > contentSize.height - 200) onEndReached();
      }}
      contentContainerStyle={contentStyle}
    >
      {children}
    </ScrollView>
  );
}

/**
 * Slides up from the bottom while `openKey` is set, and again whenever it changes. Tapping outside
 * or swiping down slides it away, then calls `onClose`, which should clear `openKey`.
 */
export function BottomSheet({ openKey, onClose, title, titleVariant = 'heading', subtitle, trailing, loading, maxHeight, onEndReached, contentStyle, onDismiss, children }: {
  openKey: unknown;
  onClose: () => void;
  title?: string;
  titleVariant?: 'heading' | 'bodyStrong';
  subtitle?: string;
  /** At the right of the title. */
  trailing?: React.ReactNode;
  /** Shows a spinner in place of the contents. */
  loading?: boolean;
  /** Tallest the sheet grows before its contents scroll; three quarters of the screen at most. */
  maxHeight?: number;
  onEndReached?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** Called once it has fully closed; see useAfterClose. */
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { open, progress, drag, close, scrolled, responders } = useSurface(openKey, onClose);
  const tallest = Math.min(maxHeight ?? Infinity, height * 0.75);
  const bottom = Math.max(insets.bottom - SHEET_INSET, 0);

  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={close} onDismiss={onDismiss}>
      <Overlay progress={progress} onPress={close} />
      <Animated.View
        {...responders}
        style={{
          position: 'absolute',
          left: SHEET_INSET,
          right: SHEET_INSET,
          bottom: SHEET_INSET,
          maxHeight: tallest,
          borderRadius: radius.card,
          borderWidth: 1,
          borderColor: palette.border,
          overflow: 'hidden',
          transform: [{ translateY: Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), drag) }],
        }}
      >
        <GlassFill corner={radius.card} tint={palette.sheetTint} />
        <Grabber />
        {title ? (
          <View style={[styles.row, { justifyContent: 'space-between', gap: space.md, paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.sm }]}>
            <View style={{ flexShrink: 1 }}>
              <T variant={titleVariant}>{title}</T>
              {subtitle ? <T color="textSecondary">{subtitle}</T> : null}
            </View>
            {typeof trailing === 'string' ? <T color="textSecondary">{trailing}</T> : trailing}
          </View>
        ) : null}
        {loading ? (
          <ActivityIndicator color={palette.accent} style={{ marginVertical: space.xl, marginBottom: bottom + space.xl }} />
        ) : (
          <SurfaceScroll tallest={tallest} scrolledRef={scrolled} onEndReached={onEndReached} contentStyle={[{ paddingBottom: bottom + space.lg }, contentStyle]}>
            <CloseSurface.Provider value={close}>{children}</CloseSurface.Provider>
          </SurfaceScroll>
        )}
      </Animated.View>
    </Modal>
  );
}

/**
 * Floats in the middle of the screen over the dimmed page, with a title and a close button.
 * Tapping outside or swiping down closes it.
 */
export function PopOut({ openKey, onClose, title, maxHeight, footer, onDismiss, children }: {
  openKey: unknown;
  onClose: () => void;
  title: string;
  /** Tallest it grows before its contents scroll. */
  maxHeight?: number;
  /** Under the contents, outside the scroll, such as a short message. */
  footer?: React.ReactNode;
  /** Called once it has fully closed; see useAfterClose. */
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  const { height } = useWindowDimensions();
  const { open, progress, drag, close, scrolled, responders, shown, onShow } = useSurface(openKey, onClose);
  const tallest = Math.min(maxHeight ?? Infinity, height * 0.7);
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={close} onShow={onShow} onDismiss={onDismiss}>
      <Overlay progress={progress} onPress={close} />
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: margin, pointerEvents: 'box-none' }}>
        <Animated.View
          {...responders}
          style={{
            maxHeight: tallest,
            borderRadius: radius.card,
            borderWidth: 1,
            borderColor: palette.border,
            overflow: 'hidden',
            // Glass doesn't draw under a fading parent; it comes in with `shown`, and the
            // contents fade on their own.
            opacity: liquidGlass ? 1 : progress,
            transform: [
              { translateY: Animated.add(progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }), drag) },
              { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
            ],
          }}
        >
          <GlassFill corner={radius.card} tint={palette.sheetTint} shown={shown} />
          <Animated.View style={{ flexShrink: 1, opacity: liquidGlass ? progress : 1 }}>
            <View style={[styles.row, { justifyContent: 'space-between', paddingLeft: space.xl, paddingRight: space.sm, paddingTop: space.sm }]}>
              <T variant="heading">{title}</T>
              <IconButton icon="xmark" label="Close" color="textSecondary" onPress={close} />
            </View>
            <SurfaceScroll tallest={tallest} scrolledRef={scrolled} contentStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
              {children}
            </SurfaceScroll>
            {footer}
          </Animated.View>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** A swipe this far in any direction closes the corner menu. */
const MENU_SWIPE = 36;

/**
 * A small white card that grows out of the top right corner, `top` points down, under what opened
 * it. Tapping outside or swiping it away closes it. It's a layer over the page, not a screen.
 */
export function CornerMenu({ open, onClose, top, onDismiss, children }: {
  open: boolean;
  onClose: () => void;
  top: number;
  /** Called once it has fully closed; see useAfterClose. */
  onDismiss?: () => void;
  children: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(0));
  const closing = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const reduce = useReduceMotion();
  // Its glass comes in once the system has shown it, as in PopOut.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!open) return;
    closing.current = false;
    progress.setValue(0);
    timing(progress, 1, motion.menu).start();
  }, [open, progress]);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    setShown(false);
    timing(progress, 0, motion.menu * 0.7).start(() => onClose());
  }, [progress, onClose]);
  const moved = (e: GestureResponderEvent) => Math.hypot(e.nativeEvent.pageX - start.current.x, e.nativeEvent.pageY - start.current.y);
  return (
    <Modal visible={open} transparent animationType="none" onRequestClose={close} onShow={() => setShown(true)} onDismiss={onDismiss}>
      <Overlay progress={progress} onPress={close} />
      <Animated.View
        accessibilityViewIsModal
        onStartShouldSetResponderCapture={(e) => {
          start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          return false;
        }}
        onMoveShouldSetResponderCapture={(e) => moved(e) > SWIPE_SLOP}
        onResponderRelease={(e) => {
          if (moved(e) > MENU_SWIPE) close();
        }}
        style={{
          position: 'absolute',
          top,
          right: margin,
          width: width * (2 / 3),
          minHeight: height / 3,
          borderRadius: radius.menu,
          borderWidth: 1,
          borderColor: palette.border,
          boxShadow: menuShadow,
          // Glass doesn't draw under a fading parent; the contents fade on their own.
          opacity: liquidGlass ? 1 : progress,
          transformOrigin: 'top right',
          transform: reduce ? [] : [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }],
        }}
      >
        <View style={[StyleSheet.absoluteFill, { borderRadius: radius.menu, overflow: 'hidden' }]}>
          <GlassFill corner={radius.menu} tint={palette.menuTint} shown={shown} />
        </View>
        <Animated.View style={{ flexGrow: 1, opacity: liquidGlass ? progress : 1 }}>
          <CloseSurface.Provider value={close}>{children}</CloseSurface.Provider>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
