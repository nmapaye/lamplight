import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { act } from './act.ts';
import { margin, radius, space } from './theme.ts';
import { Icon, styles, useTheme } from './ui.tsx';

export function Composer({ placeholder, onSend, maxLength }: { placeholder: string; onSend: (text: string) => Promise<void>; maxLength: number }) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = () =>
    act(async () => {
      const t = text.trim();
      if (!t) return;
      await onSend(t);
      setText('');
    }, setBusy);
  return (
    <View
      style={[
        styles.row,
        {
          gap: space.sm,
          paddingHorizontal: margin,
          paddingTop: space.sm,
          paddingBottom: Math.max(insets.bottom, space.sm),
          borderTopWidth: 1,
          borderTopColor: palette.divider,
          backgroundColor: palette.paper,
        },
      ]}
    >
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={palette.inkFaint}
        multiline
        maxLength={maxLength}
        style={{
          flex: 1,
          maxHeight: 120,
          backgroundColor: palette.card,
          color: palette.ink,
          borderRadius: radius.md,
          paddingHorizontal: space.md,
          paddingVertical: 10,
          fontSize: 16,
        }}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Send"
        disabled={busy || !text.trim()}
        onPress={send}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: palette.lamp,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: busy || !text.trim() ? 0.4 : 1,
        }}
      >
        <Icon name="arrow.up" size={18} color="onLamp" />
      </Pressable>
    </View>
  );
}
