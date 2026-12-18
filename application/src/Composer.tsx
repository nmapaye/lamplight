import { useState, type Ref } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { act } from './act.ts';
import { pickPhoto } from './photo.ts';
import { margin, palette, radius, space, typography } from './theme.ts';
import { Icon, styles } from './ui.tsx';

/**
 * The text box at the bottom of a thread. With `photos`, a button attaches one photo from the
 * camera or the library, and a message can be a photo alone.
 */
export function Composer({ placeholder, onSend, maxLength, photos = false, inputRef }: {
  placeholder: string;
  onSend: (text: string, photo: string | null) => Promise<void>;
  maxLength: number;
  photos?: boolean;
  inputRef?: Ref<TextInputInstance>;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const ready = !busy && !picking && (text.trim().length > 0 || photo !== null);

  const send = () =>
    act(async () => {
      const t = text.trim();
      if (!t && !photo) return;
      await onSend(t, photo);
      setText('');
      setPhoto(null);
    }, setBusy);

  const attach = (source: 'camera' | 'library') =>
    act(async () => {
      try {
        const picked = await pickPhoto(source);
        if (picked) setPhoto(picked);
      } catch (e) {
        if (e instanceof Error && e.message === 'camera-permission') {
          Alert.alert('Camera access', 'Turn on camera access for Wellspring in the Settings app to take a photo here.');
          return;
        }
        throw e;
      }
    }, setPicking);

  const choose = () =>
    Alert.alert('Add a photo', undefined, [
      { text: 'Take photo', onPress: () => void attach('camera') },
      { text: 'Choose from library', onPress: () => void attach('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <View
      style={{
        gap: space.sm,
        paddingHorizontal: margin,
        paddingTop: space.sm,
        paddingBottom: Math.max(insets.bottom, space.sm),
        borderTopWidth: 1,
        borderTopColor: palette.border,
        backgroundColor: palette.background,
      }}
    >
      {photo ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Image
            accessibilityLabel="Photo to send"
            source={{ uri: `data:image/jpeg;base64,${photo}` }}
            style={{ width: 72, height: 72, borderRadius: radius.control }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            hitSlop={8}
            disabled={busy}
            onPress={() => setPhoto(null)}
            style={{ position: 'absolute', top: -8, right: -8, backgroundColor: palette.background, borderRadius: radius.round }}
          >
            <Icon name="xmark.circle.fill" size={22} color="textSecondary" />
          </Pressable>
        </View>
      ) : null}
      <View style={[styles.row, { gap: space.sm }]}>
        {photos ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a photo"
            accessibilityState={{ busy: picking }}
            disabled={busy || picking}
            onPress={choose}
            hitSlop={6}
            style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.4 : 1 }}
          >
            {picking ? <ActivityIndicator color={palette.textSecondary} /> : <Icon name="photo" size={22} color="textSecondary" />}
          </Pressable>
        ) : null}
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor={palette.iconInactive}
          multiline
          maxLength={maxLength}
          style={{
            flex: 1,
            maxHeight: 120,
            backgroundColor: palette.card,
            color: palette.textPrimary,
            borderRadius: radius.card,
            paddingHorizontal: space.md,
            paddingVertical: 10,
            ...typography.body,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !ready, busy }}
          disabled={!ready}
          onPress={send}
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.round,
            backgroundColor: palette.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: ready ? 1 : 0.4,
          }}
        >
          {busy ? <ActivityIndicator color={palette.onAccent} /> : <Icon name="arrow.up" size={18} color="onAccent" />}
        </Pressable>
      </View>
    </View>
  );
}
