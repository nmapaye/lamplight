import { forwardRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type PressableProps } from 'react-native';
import type { TabTriggerSlotProps } from 'expo-router/ui';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { dock, glows, gradients, linearGradient, palette, radius, sizes, space } from './theme.ts';
import { styles } from './ui.tsx';

type DockIconName = 'home' | 'people' | 'camera';

const orbOverhang = dock.orbLift + (sizes.cameraButton - sizes.touch) / 2;
const pillTop = orbOverhang - dock.paddingY;

function DockIcon({ name, size, color }: { name: DockIconName; size: number; color: string }) {
  return (
    <Svg accessible={false} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={dock.stroke} strokeLinecap="round" strokeLinejoin="round">
      {name === 'home' ? (
        <Path d="M12 21v-8 M12 13c0-4.2 3-7 8-7 0 5-3.2 7.6-8 7z M12 11c0-3.2-2.4-5.6-7-5.6 0 4 2.6 5.6 7 5.6z" />
      ) : name === 'people' ? (
        <>
          <Circle cx={9} cy={8} r={3.2} />
          <Circle cx={16.5} cy={9} r={2.6} />
          <Path d="M3.5 19.5c.6-3.2 2.9-5.2 5.5-5.2s4.9 2 5.5 5.2 M15 14.3c2.6-.3 4.7 1.5 5.4 4.4" />
        </>
      ) : (
        <>
          <Rect x={3} y={7} width={18} height={13} rx={4} />
          <Path d="M8.5 7 10 4.5h4L15.5 7" />
          <Circle cx={12} cy={13.5} r={3.4} />
        </>
      )}
    </Svg>
  );
}

export const OrbTab = forwardRef<ComponentRef<typeof Pressable>, TabTriggerSlotProps & {
  icon: 'home' | 'people';
  label: string;
  badge?: boolean;
}>(function OrbTab({ icon, label, badge, isFocused, ...rest }, ref) {
  return (
    <Pressable
      ref={ref}
      {...(rest as PressableProps)}
      accessibilityRole="tab"
      accessibilityLabel={badge ? `${label}, new friend requests` : label}
      accessibilityState={{ selected: isFocused }}
      style={{ width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' }}
    >
      <DockIcon name={icon} size={dock.icon} color={isFocused ? palette.accent : palette.iconInactive} />
      <View style={{ marginTop: dock.dotGap, width: dock.dotSize, height: dock.dotSize, borderRadius: radius.round, backgroundColor: isFocused ? palette.dotGreen : 'transparent' }} />
      {badge ? <View style={{ position: 'absolute', top: 5, right: 5, width: dock.dotSize, height: dock.dotSize, borderRadius: radius.round, backgroundColor: palette.accent }} /> : null}
    </Pressable>
  );
});

export function CameraOrb({ onPress }: { onPress: () => void }) {
  const orb = sizes.cameraButton;
  const haloOffset = (orb - dock.haloSize) / 2;
  return (
    <View pointerEvents="box-none" style={{ width: orb, height: sizes.touch + orbOverhang, marginTop: -orbOverhang, alignSelf: 'flex-start' }}>
      <View pointerEvents="none" style={{ position: 'absolute', top: haloOffset, left: haloOffset, width: dock.haloSize, height: dock.haloSize, borderRadius: radius.round, backgroundImage: dock.halo }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log quiet time"
        onPress={onPress}
        style={({ pressed }) => [{
          position: 'absolute',
          top: 0,
          width: orb,
          height: orb,
          borderRadius: radius.round,
          backgroundColor: palette.accent,
          backgroundImage: linearGradient(gradients.camera),
          borderWidth: dock.orbBorderWidth,
          borderColor: dock.orbBorder,
          alignItems: 'center',
          justifyContent: 'center',
        }, pressed && styles.pressed]}
      >
        <DockIcon name="camera" size={dock.orbIcon} color={palette.onCamera} />
      </Pressable>
    </View>
  );
}

export function DockFade() {
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: dock.fadeHeight, backgroundImage: glows.tabBar }} />;
}

export function OrbTabBar({ children }: { children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom - space.sm, space.md), alignItems: 'center' }}>
      <View pointerEvents="box-none">
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: pillTop, borderRadius: radius.round, boxShadow: dock.shadow }]}>
          <View style={[StyleSheet.absoluteFill, { borderRadius: radius.round, overflow: 'hidden', borderWidth: dock.borderWidth, borderColor: dock.border, backgroundColor: Platform.OS === 'ios' ? 'transparent' : dock.fallback }]}>
          {Platform.OS === 'ios' ? (<>
            <BlurView tint="light" intensity={dock.blur} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: dock.fill }]} />
          </>) : null}
          </View>
        </View>
        <View pointerEvents="box-none" style={[styles.row, { gap: dock.gap, paddingHorizontal: dock.paddingX, paddingTop: orbOverhang, paddingBottom: dock.paddingY }]}>
          {children}
        </View>
      </View>
    </View>
  );
}
