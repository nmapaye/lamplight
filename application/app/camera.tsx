// The in-app camera: a dark viewfinder, close and flash at the top, the library, shutter and Next
// at the bottom, and the photos taken so far (tap one to delete it). With the archived selfie
// feature and its setting on, the front camera takes one right after each photo. Next goes on to the Log screen; with
// `more` (how many photos still fit), the photos go back to the Log screen that asked for them.
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { act } from '../src/act.ts';
import { getMyCheckIn } from '../src/backend/checkins.ts';
import { LIMITS, type CheckIn } from '../src/backend/types.ts';
import { deliverPhotos, openLog, type LogDraft } from '../src/capture.ts';
import { features } from '../src/features.ts';
import { pickPhoto, shrinkPhoto } from '../src/photo.ts';
import { photoTotal } from '../src/quietTime.ts';
import { usePrefs } from '../src/prefs.ts';
import { useReady } from '../src/session.tsx';
import { BottomSheet, useAfterClose } from '../src/sheets.tsx';
import { palette, radius, sizes, space } from '../src/theme.ts';
import { Button, GlassFill, Icon, T, liquidGlass, styles, type IconName } from '../src/ui.tsx';

const SHUTTER = 76;
const THUMB = 52;
/** The "Your quiet time" chip's height. */
const CHIP = 28;
/** How long the front camera gets to start before the selfie, at most. */
const SELFIE_WAIT_MS = 1200;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A round control over the viewfinder. */
function Control({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        { width: sizes.iconButton, height: sizes.iconButton, borderRadius: radius.round, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', opacity: disabled && !liquidGlass ? 0.4 : 1 },
        pressed && !liquidGlass && styles.pressed,
      ]}
    >
      <GlassFill corner={sizes.iconButton / 2} dark interactive />
      {/* Glass doesn't draw under a faded parent, so only the icon fades. */}
      <View style={{ opacity: disabled && liquidGlass ? 0.4 : 1 }}>
        <Icon name={icon} size={20} color="onCamera" />
      </View>
    </Pressable>
  );
}

/** "Today already has an entry": add the new photos to it, replace it, or cancel. */
function EntryExists({ existing, adding, onAdd, onReplace, onCancel, onDismiss }: {
  existing: CheckIn | null;
  adding: number;
  onAdd: () => void;
  onReplace: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}) {
  const room = existing ? LIMITS.photos - photoTotal(existing) : 0;
  return (
    <BottomSheet openKey={existing} onClose={onCancel} onDismiss={onDismiss} title="Today already has an entry" contentStyle={{ paddingHorizontal: space.xl, gap: space.sm }}>
      <Button label="Add to today’s entry" disabled={room <= 0} onPress={onAdd} />
      {room <= 0 ? (
        <T variant="caption" color="textSecondary" align="center">It has {LIMITS.photos} photos, the most an entry holds.</T>
      ) : adding > room ? (
        <T variant="caption" color="textSecondary" align="center">It has room for {room} more {room === 1 ? 'photo' : 'photos'}.</T>
      ) : null}
      <Button label="Replace" kind="secondary" onPress={onReplace} />
      <T variant="caption" color="textSecondary" align="center">Replacing can’t be undone.</T>
      <Button label="Cancel" kind="quiet" onPress={onCancel} />
    </BottomSheet>
  );
}

export default function CameraScreen() {
  const { more } = useLocalSearchParams<{ more?: string }>();
  const { db, me, today } = useReady();
  const prefs = usePrefs();
  const selfie = features.selfieEnabled && prefs.selfie;
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const cameraReady = useRef<(() => void) | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [flash, setFlash] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Set when Next finds today already has an entry.
  const [existing, setExisting] = useState<CheckIn | null>(null);
  // The Log screen opens once that sheet has closed.
  const { after, onDismiss } = useAfterClose();
  const logAfterSheet = (draft: LogDraft) => {
    after(() => openLog(draft));
    setExisting(null);
  };
  const room = more ? Math.max(0, Number(more)) : LIMITS.photos;
  const full = photos.length >= room;

  // Ask once; after a no, the screen points to Settings and the library still works.
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) void requestPermission();
  }, [permission, requestPermission]);

  // Leaving without Next hands the Log screen nothing.
  useEffect(() => () => deliverPhotos([]), []);

  const add = (photo: string) => setPhotos((list) => [...list, photo].slice(0, room));

  /** Flips to the front camera, takes a selfie, and flips back. */
  const takeSelfie = async () => {
    const ready = new Promise<void>((resolve) => {
      cameraReady.current = resolve;
    });
    setFacing('front');
    await Promise.race([ready, wait(SELFIE_WAIT_MS)]);
    try {
      const picture = await camera.current?.takePictureAsync({ quality: 0.8 });
      if (picture) add(await shrinkPhoto(picture.uri));
    } finally {
      setFacing('back');
    }
  };

  const shoot = () =>
    act(async () => {
      const picture = await camera.current?.takePictureAsync({ quality: 0.8 });
      if (!picture) return;
      add(await shrinkPhoto(picture.uri));
      if (selfie && photos.length + 1 < room) await takeSelfie();
    }, setBusy);

  const library = () =>
    act(async () => {
      const photo = await pickPhoto('library');
      if (photo) add(photo);
    }, setBusy);

  const remove = (index: number) =>
    Alert.alert('Delete this photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => setPhotos((list) => list.filter((_, i) => i !== index)) },
    ]);

  const next = () =>
    act(async () => {
      if (more) {
        deliverPhotos(photos);
        router.back();
        return;
      }
      // Read today's entry fresh: it may have changed while the camera was open.
      const entry = await getMyCheckIn(db, me, today);
      if (entry) setExisting(entry);
      else openLog({ day: today, mode: 'new', existing: null, photos });
    }, setBusy);

  return (
    <View style={{ flex: 1, backgroundColor: palette.camera }}>
      {permission?.granted ? (
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing={facing}
          flash={flash ? 'on' : 'off'}
          onCameraReady={() => {
            cameraReady.current?.();
            cameraReady.current = null;
          }}
        />
      ) : permission && !permission.canAskAgain ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md }}>
          <T align="center" color="onCamera">Camera access is off.</T>
          <Button label="Open Settings" kind="secondary" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}

      <View style={[styles.row, { position: 'absolute', top: insets.top + space.sm, left: space.lg, right: space.lg, justifyContent: 'space-between' }]}>
        <Control icon="xmark" label="Close" onPress={() => router.back()} />
        <View style={{ paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: CHIP / 2, minHeight: CHIP, justifyContent: 'center', overflow: 'hidden' }}>
          <GlassFill corner={CHIP / 2} dark />
          <T variant="captionStrong" color="onCamera">Your quiet time</T>
        </View>
        <Control icon={flash ? 'bolt.fill' : 'bolt.slash.fill'} label={flash ? 'Flash on' : 'Flash off'} onPress={() => setFlash((f) => !f)} />
      </View>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + space.lg, gap: space.lg }}>
        {photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl }}>
            {photos.map((p, i) => (
              <Pressable key={`${i}-${p.length}`} accessibilityRole="button" accessibilityLabel={`Photo ${i + 1}. Delete`} onPress={() => remove(i)}>
                <Image source={{ uri: `data:image/jpeg;base64,${p}` }} style={{ width: THUMB, height: THUMB, borderRadius: radius.control, borderWidth: 2, borderColor: palette.onCamera }} />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        <View style={[styles.row, { justifyContent: 'space-between', paddingHorizontal: space.xl }]}>
          <Control icon="photo.on.rectangle" label="Choose from library" onPress={library} disabled={busy || full} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            onPress={shoot}
            disabled={busy || full || !permission?.granted}
            style={{ width: SHUTTER, height: SHUTTER, borderRadius: radius.round, borderWidth: 4, borderColor: palette.onCamera, alignItems: 'center', justifyContent: 'center', opacity: full || !permission?.granted ? 0.4 : 1 }}
          >
            {busy ? <ActivityIndicator color={palette.onCamera} /> : <View style={{ width: SHUTTER - 16, height: SHUTTER - 16, borderRadius: radius.round, backgroundColor: palette.onCamera }} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next"
            onPress={next}
            disabled={busy || photos.length === 0}
            style={({ pressed }) => [
              { minWidth: sizes.iconButton, height: sizes.iconButton, paddingHorizontal: space.md, borderRadius: radius.round, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', opacity: photos.length === 0 ? 0.4 : 1 },
              pressed && styles.pressed,
            ]}
          >
            <T variant="bodyStrong" color="onAccent">Next</T>
          </Pressable>
        </View>
      </View>

      <EntryExists
        existing={existing}
        adding={photos.length}
        onAdd={() => existing && logAfterSheet({ day: today, mode: 'add', existing, photos: photos.slice(0, LIMITS.photos - photoTotal(existing)) })}
        onReplace={() => existing && logAfterSheet({ day: today, mode: 'replace', existing, photos })}
        onCancel={() => setExisting(null)}
        onDismiss={onDismiss}
      />
    </View>
  );
}
