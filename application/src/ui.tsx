// The app's building blocks, drawn only from the tokens in theme.ts: text, the page, cards,
// buttons, icon buttons, fields, toggles, avatars and rows. Every screen builds from these.
import React from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { initials } from './domain/groups.ts';
import { reportScroll } from './onScreen.ts';
import { cardShadow, glows, gradients, linearGradient, margin, motion, palette, radius, sizes, space, typography, type Palette, type TypeVariant } from './theme.ts';

export type IconName = SymbolViewProps['name'];
type Tone = keyof Palette;

/** The spring sky-to-grass page, with a soft continuation of the riverbank on Main. */
export function PageBackground() {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.background, backgroundImage: glows.page, pointerEvents: 'none' }]} />;
}

/**
 * Whether the system draws Liquid Glass (iOS 26 and later). Where it doesn't, a frosted fill
 * stands in. Some iOS 26 betas lack the API and crash on it, hence the second check.
 */
export const liquidGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/**
 * Glass filling its parent, which clips to `corner`. Light glass for the app's surfaces; `dark`
 * for controls over a photo or the camera. `interactive` glass answers a touch, for buttons.
 * Glass doesn't draw under a partly transparent parent, so keep its parents opaque and fade it
 * with `shown`, which brings the glass in or out.
 */
export function GlassFill({ corner, dark, interactive, tint, fallback, shown = true }: {
  corner: number;
  dark?: boolean;
  interactive?: boolean;
  /** Mixed into the glass, to keep text on it readable. */
  tint?: string;
  /** The fill where Liquid Glass isn't available. */
  fallback?: string;
  shown?: boolean;
}) {
  if (!liquidGlass) {
    const fill = fallback ?? (dark ? palette.cameraControl : palette.sheet);
    return (
      <>
        {dark ? null : <BlurView intensity={40} tint="light" style={StyleSheet.absoluteFill} />}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
      </>
    );
  }
  return (
    <GlassView
      glassEffectStyle={{ style: shown ? 'regular' : 'none', animate: true, animationDuration: motion.sheet / 1000 }}
      colorScheme={dark ? 'dark' : 'light'}
      tintColor={tint}
      isInteractive={interactive}
      style={[StyleSheet.absoluteFill, { borderRadius: corner }]}
    />
  );
}

/** Translucent glass with a thin light border, `height` tall. Round ends unless `corner` is given. */
export function Glass({ height, corner, style, children }: {
  height: number;
  corner?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const round = corner ?? height / 2;
  return (
    <View
      style={[
        {
          height,
          minWidth: height,
          borderRadius: round,
          borderWidth: 1,
          borderColor: palette.border,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}
    >
      <GlassFill corner={round} />
      {children}
    </View>
  );
}

type TProps = TextProps & { variant?: TypeVariant; color?: Tone; align?: TextStyle['textAlign'] };

/** Text in one of the type styles. Labels are accent by default; everything else is primary. */
export function T({ variant = 'body', color, align, style, ...rest }: TProps) {
  const tone = color === 'accent' || (!color && variant === 'label') ? 'accentText' : color ?? 'textPrimary';
  return <Text {...rest} style={[typography[variant] as TextStyle, { color: palette[tone], textAlign: align }, style]} />;
}

export function Screen({
  children,
  scroll = true,
  padTop = true,
  contentStyle,
  background = true,
  scrollY,
  onScroll,
  ...rest
}: {
  children: React.ReactNode;
  scroll?: boolean;
  padTop?: boolean;
  /** Off when the page draws its own background, like Main under its fixed top bar. */
  background?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  /** Follows how far the page is scrolled, for something that fades as you scroll. */
  scrollY?: Animated.Value;
} & ScrollViewProps) {
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: padTop ? insets.top + space.md : space.md, paddingBottom: insets.bottom + sizes.tabBar + space.xxl, paddingHorizontal: margin };
  if (!scroll) {
    return (
      <View style={[{ flex: 1 }, pad, contentStyle]}>
        {background ? <PageBackground /> : null}
        {children}
      </View>
    );
  }
  const common = {
    contentInsetAdjustmentBehavior: padTop ? ('never' as const) : ('automatic' as const),
    style: { flex: 1 },
    contentContainerStyle: [pad, contentStyle],
    keyboardShouldPersistTaps: 'handled' as const,
  };
  // Photos on the page load as they scroll into view.
  const scrolled: ScrollViewProps['onScroll'] = (e) => {
    reportScroll();
    onScroll?.(e);
  };
  return (
    <View style={{ flex: 1 }}>
      {background ? <PageBackground /> : null}
      {scrollY ? (
        <Animated.ScrollView {...common} scrollEventThrottle={16} onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true, listener: scrolled })} {...rest}>
          {children}
        </Animated.ScrollView>
      ) : (
        <ScrollView {...common} scrollEventThrottle={100} onScroll={scrolled} {...rest}>
          {children}
        </ScrollView>
      )}
    </View>
  );
}

/** Frosted translucent white with a thin border, for any group of content. */
export function Card({ children, style, fill = palette.card, onPress, accessibilityLabel }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  fill?: string;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const body = (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius.card, overflow: 'hidden' }]}>
        <BlurView intensity={16} tint="light" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
      </View>
      {children}
    </>
  );
  if (!onPress) return <View style={[styles.card, style]}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

export function Icon({ name, size = sizes.icon, color = 'textPrimary' }: { name: IconName; size?: number; color?: Tone }) {
  return <SymbolView name={name} size={size} tintColor={palette[color]} resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
}

/** A round 44 pt button with one icon. `filled` sits on a glass disc, for use over content. */
export function IconButton({ icon, label, onPress, color = 'accent', filled, size = sizes.iconButton, style, disabled }: {
  icon: IconName;
  /** What it does, for VoiceOver. */
  label: string;
  onPress: () => void;
  color?: Tone;
  filled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  // Glass doesn't draw under a faded parent: a glass button fades only its icon, and the glass
  // itself answers a press.
  const glass = filled && liquidGlass;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={Math.max(0, (sizes.touch - size) / 2)}
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: radius.round,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: filled ? 'hidden' : 'visible',
          borderWidth: filled ? 1 : 0,
          borderColor: palette.border,
          opacity: disabled && !glass ? 0.4 : 1,
        },
        pressed && !glass && styles.pressed,
        style,
      ]}
    >
      {filled ? <GlassFill corner={size / 2} interactive fallback={palette.surface} /> : null}
      <View style={{ opacity: disabled && glass ? 0.4 : 1 }}>
        <Icon name={icon} size={Math.round(size * 0.48)} color={color} />
      </View>
    </Pressable>
  );
}

/**
 * primary: accent fill, white text. secondary: white with a border. glass: glass with a border,
 * for buttons on the page rather than in a card. quiet: accent text only.
 */
type ButtonKind = 'primary' | 'secondary' | 'glass' | 'quiet' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  busy,
  disabled,
  onDisabledPress,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  /** Called when the button is tapped while disabled (not while busy), to say what it needs. */
  onDisabledPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const fill = kind === 'primary' ? palette.accentText : kind === 'secondary' ? palette.surface : 'transparent';
  const text: Tone = kind === 'primary' ? 'onAccent' : kind === 'danger' ? 'danger' : 'accent';
  const off = disabled || busy;
  // As with IconButton, glass fades its label rather than itself.
  const glass = kind === 'glass' && liquidGlass;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={busy || (disabled && !onDisabledPress)}
      onPress={() => {
        if (off) {
          onDisabledPress?.();
          return;
        }
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, opacity: off && !glass ? 0.5 : 1 },
        kind === 'secondary' || kind === 'glass' ? styles.buttonBorder : null,
        kind === 'glass' ? { overflow: 'hidden' } : null,
        kind === 'quiet' || kind === 'danger' ? styles.buttonQuiet : null,
        pressed && !glass && styles.pressed,
        style,
      ]}
    >
      {kind === 'glass' ? <GlassFill corner={radius.control} interactive fallback={palette.surface} /> : null}
      {busy ? (
        <ActivityIndicator color={palette[text]} />
      ) : (
        <View style={[styles.row, { gap: space.sm, opacity: off && glass ? 0.5 : 1 }]}>
          {icon ? <Icon name={icon} size={18} color={text} /> : null}
          <T variant="bodyStrong" color={text}>{label}</T>
        </View>
      )}
    </Pressable>
  );
}

type ButtonProps = Omit<React.ComponentProps<typeof Button>, 'kind'>;
export const PrimaryButton = (p: ButtonProps) => <Button {...p} kind="primary" />;
export const SecondaryButton = (p: ButtonProps) => <Button {...p} kind="secondary" />;
export const TextButton = (p: ButtonProps) => <Button {...p} kind="quiet" />;

const TOGGLE = { width: 51, height: 31, thumb: 27 } as const;
const TOGGLE_TRAVEL = TOGGLE.width - TOGGLE.thumb - (TOGGLE.height - TOGGLE.thumb);

/**
 * On in accent, off in the status gray, with a white thumb that slides across. Drawn here rather
 * than with the system switch, which tints its off track darker than the status gray.
 */
export function Toggle({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const [on] = React.useState(() => new Animated.Value(value ? 1 : 0));
  React.useEffect(() => {
    Animated.timing(on, { toValue: value ? 1 : 0, duration: motion.fade, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [value, on]);
  const inset = (TOGGLE.height - TOGGLE.thumb) / 2;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => {
        Haptics.selectionAsync();
        onChange(!value);
      }}
      hitSlop={{ top: (sizes.touch - TOGGLE.height) / 2, bottom: (sizes.touch - TOGGLE.height) / 2, left: space.sm, right: space.sm }}
      style={{ width: TOGGLE.width, height: TOGGLE.height, borderRadius: radius.round, backgroundColor: palette.statusGray, opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: radius.round, backgroundColor: palette.accent, opacity: on }]} />
      <Animated.View
        style={{
          position: 'absolute',
          top: inset,
          left: inset,
          width: TOGGLE.thumb,
          height: TOGGLE.thumb,
          borderRadius: radius.round,
          backgroundColor: palette.surface,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: palette.border,
          transform: [{ translateX: on.interpolate({ inputRange: [0, 1], outputRange: [0, TOGGLE_TRAVEL] }) }],
        }}
      />
    </Pressable>
  );
}

/** A labeled setting with a toggle at its right. */
export function ToggleRow({ title, subtitle, value, onChange, disabled }: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.row, { gap: space.md, minHeight: sizes.touch }]}>
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong">{title}</T>
        {subtitle ? <T variant="caption" color="textSecondary">{subtitle}</T> : null}
      </View>
      <Toggle value={value} onChange={onChange} label={title} disabled={disabled} />
    </View>
  );
}

/** White, round-cornered, with its label above. */
export function Field(props: TextInputProps & { label?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginTop: space.md }}>
      {label ? <T variant="label" style={{ marginBottom: space.xs }}>{label}</T> : null}
      <TextInput placeholderTextColor={palette.iconInactive} selectionColor={palette.accent} {...rest} style={[styles.field, style]} />
    </View>
  );
}

/** A round picture: the photo, or initials on gray. Groups pass their own `fill`. */
export function Avatar({ name, size = 36, photo, fill = palette.noPhoto }: { name: string; size?: number; photo?: string | null; fill?: string }) {
  const frame = { width: size, height: size, borderRadius: radius.round, overflow: 'hidden' as const };
  if (photo) {
    return (
      <View accessibilityLabel={name} style={frame}>
        <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={{ width: '100%', height: '100%' }} />
      </View>
    );
  }
  return (
    <View accessibilityLabel={name} style={[frame, { backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={[typography.bodyStrong, { fontSize: size * 0.38, lineHeight: size * 0.5, color: palette.onAccent }]}>{initials(name)}</Text>
    </View>
  );
}

/** A thin line between rows in a card. */
/** A one-line search box with a clear button. */
export function SearchField({ value, onChange, placeholder, label }: { value: string; onChange: (v: string) => void; placeholder: string; label: string }) {
  return (
    <View style={[styles.row, styles.field, { paddingVertical: 0, gap: space.sm, marginTop: space.md }]}>
      <Icon name="magnifyingglass" size={16} color="iconInactive" />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={palette.iconInactive}
        selectionColor={palette.accent}
        accessibilityLabel={label}
        autoCorrect={false}
        autoCapitalize="none"
        spellCheck={false}
        returnKeyType="search"
        style={{ flex: 1, fontSize: 16, color: palette.textPrimary, minHeight: sizes.touch }}
      />
      {value.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={space.sm} onPress={() => onChange('')}>
          <Icon name="xmark.circle.fill" size={18} color="iconInactive" />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Divider() {
  return <View style={{ height: 1, backgroundColor: palette.border, marginVertical: space.xs }} />;
}

/** A list row: leading view, title and subtitle, trailing view. */
export function Row({ leading, title, subtitle, trailing, onPress, accessibilityLabel }: {
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const body = (
    <View style={[styles.row, { gap: space.md, paddingVertical: space.sm, minHeight: sizes.touch }]}>
      {leading}
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>{title}</T>
        {subtitle ? <T variant="caption" color="textSecondary" numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {trailing}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
      {body}
    </Pressable>
  );
}

/** An icon on a small rounded tile, at the start of a card or row. */
export function IconTile({ icon, tone, size = 40, children }: {
  icon?: IconName;
  tone: 'amber' | 'green' | 'sky';
  size?: number;
  /** A drawn icon, in place of a system one. */
  children?: React.ReactNode;
}) {
  const fill = tone === 'amber' ? { backgroundColor: palette.dotGold, backgroundImage: linearGradient(gradients.amber) } : { backgroundColor: tone === 'green' ? palette.todayCapsuleFill : palette.skyTint };
  return (
    <View style={[{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center' }, fill]}>
      {icon ? <Icon name={icon} size={size * 0.48} color={tone === 'amber' ? 'onAccent' : tone === 'green' ? 'accent' : 'skyText'} /> : children}
    </View>
  );
}

/** The chevron at the end of a row that opens something. */
export function Chevron() {
  return <Icon name="chevron.right" size={14} color="iconInactive" />;
}

/** A row of choices, one selected. */
export function Segmented<V extends string>({ value, options, onChange }: {
  value: V;
  options: readonly { value: V; label: string }[];
  onChange: (v: V) => void;
}) {
  return (
    <View style={[styles.row, { backgroundColor: palette.track, borderRadius: radius.control, padding: 3, marginTop: space.md }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              Haptics.selectionAsync().catch(() => undefined);
              onChange(o.value);
            }}
            style={{ flex: 1, minHeight: 36, justifyContent: 'center', borderRadius: radius.control - 3, alignItems: 'center', backgroundColor: on ? palette.skyTint : 'transparent' }}
          >
            <T variant="captionStrong" color={on ? 'skyText' : 'textSecondary'}>{o.label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A photo from a file on the phone or a data URI. `full` loads over it, so there's never a gap. */
export function Photo({ uri, full, height = 220 }: { uri: string | null; full?: string | null; height?: number }) {
  const fill = { width: '100%', height: '100%' } as const;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={uri || full ? 'Quiet time photo' : 'Loading photo'} style={{ width: '100%', height, borderRadius: radius.control, overflow: 'hidden', backgroundColor: palette.track }}>
      {uri ? <Image source={{ uri }} style={fill} resizeMode="cover" fadeDuration={0} /> : null}
      {full && full !== uri ? <Image source={{ uri: full }} style={[StyleSheet.absoluteFill, fill]} resizeMode="cover" fadeDuration={0} /> : null}
    </View>
  );
}

/** A QT's photos: one fills the width; more sit side by side. A null one is still loading. */
export function Photos({ uris, full, height = 220 }: { uris: readonly (string | null)[]; full?: readonly (string | null)[]; height?: number }) {
  if (uris.length === 0) return null;
  if (uris.length === 1) return <Photo uri={uris[0]} full={full?.[0]} height={height} />;
  return (
    <View style={{ flexDirection: 'row', gap: space.xs }}>
      {uris.map((uri, i) => (
        <View key={i} style={{ flex: 1 }}>
          <Photo uri={uri} full={full?.[i]} height={Math.round(height * 0.75)} />
        </View>
      ))}
    </View>
  );
}

/** A heading over a part of a page, with an optional action at its right. */
export function SectionTitle({ children, action, badge }: { children: string; action?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.xl, marginBottom: space.sm, minHeight: sizes.touch - space.sm }]}>
      <View style={[styles.row, { gap: space.sm, flexShrink: 1 }]}>
        <T variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>{children}</T>
        {badge}
      </View>
      {action}
    </View>
  );
}

/** A card's title, at the top inside the card. */
export function CardTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginBottom: space.md }]}>
      <T variant="heading">{children}</T>
      {action}
    </View>
  );
}

/** A small rounded tag, such as a book you read. */
export function Chip({ label, tone = 'plain' }: { label: string; tone?: 'plain' | 'accent' | 'complete' }) {
  const bg = tone === 'plain' ? palette.track : tone === 'accent' ? palette.skyTint : palette.complete;
  const fg: Tone = tone === 'plain' ? 'textPrimary' : tone === 'accent' ? 'skyText' : 'onComplete';
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.round, paddingHorizontal: space.md, paddingVertical: space.xs }}>
      <T variant="captionStrong" color={fg}>{label}</T>
    </View>
  );
}

export function Empty({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
      <T variant="heading" align="center">{title}</T>
      {body ? <T color="textSecondary" align="center" style={{ marginTop: space.sm }}>{body}</T> : null}
      {children ? <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>{children}</View> : null}
    </Card>
  );
}

/** A spinner. When it has been spinning a few seconds it says a connection is needed. */
export function Loading() {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: margin, gap: space.md }}>
      <PageBackground />
      <ActivityIndicator color={palette.accent} />
      {slow ? <T color="textSecondary" align="center">Still loading. Wellspring needs an internet connection for this.</T> : null}
    </View>
  );
}

/** When Loading starts to say it needs a connection, in ms. */
const SLOW_LOAD = 5000;

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { borderRadius: radius.card, padding: space.lg, borderWidth: 1, borderColor: palette.border, marginTop: space.md, boxShadow: cardShadow },
  button: { minHeight: sizes.button, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  buttonBorder: { borderWidth: 1, borderColor: palette.border },
  buttonQuiet: { minHeight: sizes.touch },
  field: {
    ...typography.body,
    fontSize: 16,
    lineHeight: undefined,
    color: palette.textPrimary,
    backgroundColor: palette.surface,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: palette.border,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    minHeight: sizes.touch + 6,
  },
  pressed: { opacity: 0.7 },
});
