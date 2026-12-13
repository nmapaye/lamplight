import React from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
  type ImageStyle,
  type ScrollViewProps,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { avatarHue, initials } from './domain/groups.ts';
import { dark, light, margin, radius, space, type, type Palette, type TypeVariant } from './theme.ts';

export function useTheme() {
  const isDark = useColorScheme() === 'dark';
  return { isDark, palette: isDark ? dark : light };
}

type TProps = TextProps & { variant?: TypeVariant; color?: keyof Palette; align?: TextStyle['textAlign'] };

export function T({ variant = 'body', color = 'ink', align, style, ...rest }: TProps) {
  const { palette } = useTheme();
  return <Text {...rest} style={[type[variant] as TextStyle, { color: palette[color], textAlign: align }, style]} />;
}

export function Screen({
  children,
  scroll = true,
  padTop = true,
  contentStyle,
  ...rest
}: { children: React.ReactNode; scroll?: boolean; padTop?: boolean; contentStyle?: StyleProp<ViewStyle> } & ScrollViewProps) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const pad = { paddingTop: padTop ? insets.top + space.md : space.md, paddingBottom: insets.bottom + 96, paddingHorizontal: margin };
  if (!scroll) return <View style={[{ flex: 1, backgroundColor: palette.paper }, pad, contentStyle]}>{children}</View>;
  return (
    <ScrollView
      contentInsetAdjustmentBehavior={padTop ? 'never' : 'automatic'}
      style={{ flex: 1, backgroundColor: palette.paper }}
      contentContainerStyle={[pad, contentStyle]}
      keyboardShouldPersistTaps="handled"
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const { palette } = useTheme();
  const base = [styles.card, { backgroundColor: palette.card, borderColor: palette.divider }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [base, pressed && { opacity: 0.85 }]}
    >
      {children}
    </Pressable>
  );
}

export function Icon({ name, size = 20, color = 'ink' }: { name: SymbolViewProps['name']; size?: number; color?: keyof Palette }) {
  const { palette } = useTheme();
  return <SymbolView name={name} size={size} tintColor={palette[color]} resizeMode="scaleAspectFit" style={{ width: size, height: size }} />;
}

type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  busy,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: SymbolViewProps['name'];
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette } = useTheme();
  const fill = kind === 'primary' ? palette.lamp : kind === 'secondary' ? palette.cardAlt : 'transparent';
  const text: keyof Palette = kind === 'primary' ? 'onLamp' : kind === 'danger' ? 'danger' : kind === 'quiet' ? 'lampText' : 'ink';
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={() => {
        Haptics.selectionAsync().catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fill, opacity: off ? 0.5 : pressed ? 0.8 : 1 },
        kind === 'quiet' || kind === 'danger' ? styles.buttonQuiet : null,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={palette[text]} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={18} color={text} /> : null}
          <T variant="bodyStrong" color={text} style={icon ? { marginLeft: space.sm } : null}>
            {label}
          </T>
        </View>
      )}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string }) {
  const { palette } = useTheme();
  const { label, style, ...rest } = props;
  return (
    <View style={{ marginTop: space.md }}>
      {label ? <T variant="label" color="inkSoft" style={{ marginBottom: space.xs }}>{label}</T> : null}
      <TextInput
        placeholderTextColor={palette.inkFaint}
        {...rest}
        style={[styles.field, { backgroundColor: palette.card, color: palette.ink, borderColor: palette.divider }, style]}
      />
    </View>
  );
}

export function Avatar({ uid, name, size = 36, done }: { uid: string; name: string; size?: number; done?: boolean }) {
  const { palette, isDark } = useTheme();
  const hue = avatarHue(uid);
  return (
    <View
      accessibilityLabel={done === undefined ? name : `${name}, ${done ? 'read today' : 'not yet today'}`}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `hsl(${hue}, 45%, ${isDark ? 32 : 82}%)`,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: done ? 2.5 : 0,
        borderColor: palette.done,
      }}
    >
      <Text style={{ fontSize: size * 0.38, fontWeight: '700', color: `hsl(${hue}, 40%, ${isDark ? 88 : 24}%)` }}>{initials(name)}</Text>
    </View>
  );
}

export function Photo({ base64, height = 220 }: { base64: string; height?: number }) {
  return (
    <Image
      accessibilityLabel="Check-in photo"
      source={{ uri: `data:image/jpeg;base64,${base64}` }}
      style={{ width: '100%', height, borderRadius: radius.md }}
      resizeMode="cover"
    />
  );
}

function PhotoTile({ base64, index, total, style }: { base64: string; index: number; total: number; style: StyleProp<ImageStyle> }) {
  return (
    <Image
      accessibilityLabel={total === 1 ? 'Check-in photo' : `Check-in photo ${index + 1} of ${total}`}
      source={{ uri: `data:image/jpeg;base64,${base64}` }}
      style={[{ borderRadius: radius.md }, style]}
      resizeMode="cover"
    />
  );
}

export function PhotoGrid({ photos, compact = false }: { photos: readonly string[]; compact?: boolean }) {
  if (photos.length === 0) return null;
  if (photos.length === 1) {
    return <PhotoTile base64={photos[0]} index={0} total={1} style={{ width: '100%', height: compact ? 168 : 220 }} />;
  }
  if (photos.length === 2) {
    const h = compact ? 136 : 176;
    return (
      <View style={[styles.row, { gap: 6 }]}>
        {photos.map((p, i) => (
          <PhotoTile key={i} base64={p} index={i} total={2} style={{ flex: 1, height: h }} />
        ))}
      </View>
    );
  }
  if (photos.length === 3) {
    const h = compact ? 168 : 204;
    return (
      <View style={{ flexDirection: 'row', gap: 6, height: h }}>
        <PhotoTile base64={photos[0]} index={0} total={3} style={{ flex: 1.25, height: '100%' }} />
        <View style={{ flex: 1, gap: 6 }}>
          <PhotoTile base64={photos[1]} index={1} total={3} style={{ flex: 1, width: '100%' }} />
          <PhotoTile base64={photos[2]} index={2} total={3} style={{ flex: 1, width: '100%' }} />
        </View>
      </View>
    );
  }
  const shown = photos.slice(0, 4);
  const h = compact ? 100 : 124;
  return (
    <View style={{ gap: 6 }}>
      {[0, 2].map((start) => (
        <View key={start} style={[styles.row, { gap: 6 }]}>
          {shown.slice(start, start + 2).map((p, offset) => (
            <PhotoTile key={start + offset} base64={p} index={start + offset} total={shown.length} style={{ flex: 1, height: h }} />
          ))}
        </View>
      ))}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: React.ReactNode }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.xl, marginBottom: space.sm }]}>
      <T variant="label" color="inkSoft">{children}</T>
      {action}
    </View>
  );
}

export function Pill({ label, tone = 'lamp' }: { label: string; tone?: 'lamp' | 'done' | 'soft' }) {
  const { palette } = useTheme();
  const bg = tone === 'lamp' ? palette.lamp : tone === 'done' ? palette.done : palette.cardAlt;
  const fg: keyof Palette = tone === 'soft' ? 'inkSoft' : tone === 'lamp' ? 'onLamp' : 'card';
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      <T variant="caption" color={fg} style={{ fontWeight: '700' }}>{label}</T>
    </View>
  );
}

export function Empty({ title, body, children }: { title: string; body?: string; children?: React.ReactNode }) {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: space.xl }}>
      <T variant="heading" align="center">{title}</T>
      {body ? <T color="inkSoft" align="center" style={{ marginTop: space.sm }}>{body}</T> : null}
      {children ? <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>{children}</View> : null}
    </Card>
  );
}

export function Loading() {
  const { palette } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper }}>
      <ActivityIndicator color={palette.lamp} />
    </View>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  card: { borderRadius: radius.lg, padding: space.lg, borderWidth: StyleSheet.hairlineWidth, marginTop: space.md },
  button: { minHeight: 50, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  buttonQuiet: { minHeight: 40 },
  field: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.lg, paddingVertical: 14, fontSize: 17 },
});
