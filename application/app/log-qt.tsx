// Log quiet time, after the camera: the photos (tap one to delete it, "+" for more), the passage,
// what stood out to you, then Log. Logging counts toward your streak and your groups' days.
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { confirm } from '../src/act.ts';
import { getMyCheckIn } from '../src/backend/checkins.ts';
import { LIMITS, type CheckIn } from '../src/backend/types.ts';
import { logDraft, takeMorePhotos, type LogDraft } from '../src/capture.ts';
import type { Passage } from '../src/domain/passages.ts';
import { PassageEditor, suggestedReading } from '../src/PassagePicker.tsx';
import { dataUri } from '../src/phonePhotos.ts';
import { useCheckInSharing } from '../src/CheckInSharing.tsx';
import { PhotoPrivacyNotice } from '../src/PhotoPrivacyNotice.tsx';
import { logQuietTime, photosToEdit, photoTotal, tellMissed, useLogScreen, type EditPhoto } from '../src/quietTime.ts';
import { useReady } from '../src/session.tsx';
import { palette, radius, space } from '../src/theme.ts';
import { Button, Field, Icon, IconButton, Screen, styles } from '../src/ui.tsx';

const THUMB = 76;

/** The photos so far, then a dashed "+" while there's room for more. Tapping a photo deletes it. */
function Thumbnails({ photos, canAdd, onAdd, onDelete }: { photos: readonly EditPhoto[]; canAdd: boolean; onAdd: () => void; onDelete: (index: number) => void }) {
  return (
    <View style={[styles.row, { gap: space.sm, flexWrap: 'wrap' }]}>
      {photos.map((p, i) => (
        <Pressable key={`${i}-${p.uri.length}`} accessibilityRole="button" accessibilityLabel={`Photo ${i + 1}. Delete`} onPress={() => onDelete(i)}>
          <Image source={{ uri: p.uri }} style={{ width: THUMB, height: THUMB, borderRadius: radius.control }} />
        </Pressable>
      ))}
      {canAdd ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          onPress={onAdd}
          style={({ pressed }) => [
            { width: THUMB, height: THUMB, borderRadius: radius.control, borderWidth: 1.5, borderStyle: 'dashed', borderColor: palette.statusGray, alignItems: 'center', justifyContent: 'center' },
            pressed && styles.pressed,
          ]}
        >
          <Icon name="plus" size={22} color="accent" />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function LogQtScreen() {
  const [start] = useState(logDraft);
  useEffect(() => {
    // Nothing to log, for example after the app reloaded on this screen.
    if (!start) router.back();
  }, [start]);
  return start ? <LogQt start={start} /> : null;
}

function LogQt({ start }: { start: LogDraft }) {
  const { db, me, groups, myCheckIns } = useReady();
  const { stillHere, saving } = useLogScreen();
  const existing: CheckIn | null = start.existing;
  // After a Log that saved it but missed some groups: the next Log tries them again, and the
  // photos on screen are all of the quiet time's, so they replace what's saved.
  const [missed, setMissed] = useState<string[]>([]);
  const [mode, setMode] = useState(start.mode);
  // Adding to today's entry leaves room only for the photos it doesn't have yet.
  const room = mode === 'add' && existing ? LIMITS.photos - photoTotal(existing) : LIMITS.photos;
  const [photos, setPhotos] = useState<EditPhoto[]>(() => start.photos.slice(0, room).map((p) => ({ uri: dataUri(p) })));
  const [passages, setPassages] = useState<Passage[]>(existing?.passages ?? []);
  const [note, setNote] = useState(existing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const suggestion = suggestedReading(groups, myCheckIns, start.day)[0] ?? null;

  const addPhotos = async () => {
    const more = await takeMorePhotos(room - photos.length);
    if (more.length) setPhotos((list) => [...list, ...more.map((p) => ({ uri: dataUri(p) }))].slice(0, room));
  };

  const remove = (index: number) =>
    Alert.alert('Delete this photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => setPhotos((list) => list.filter((_, i) => i !== index)) },
    ]);

  // Once a Log has saved it, there's nothing to discard.
  const close = () =>
    missed.length ? router.back() : confirm('Discard this quiet time?', 'Nothing has been logged yet.', 'Discard', () => router.back());

  const sharing = useCheckInSharing(start.day, busy);
  const log = () => sharing.submit(async value => {
    const logged = await saving(async () => {
      // Read the entry fresh: it may have changed since the camera opened.
      const latest = await getMyCheckIn(db, me, start.day);
      const kept = mode === 'add' ? await photosToEdit(db, me, latest) : [];
      return logQuietTime(
        db,
        me,
        { day: start.day, passages, note: note.trim() || null, photos: [...kept, ...photos].slice(0, LIMITS.photos) },
        value,
      );
    });
    if (logged.missed.length === 0) {
      if (stillHere()) router.back();
      return logged.missed;
    }
    setMode('replace');
    setPhotos(logged.photos);
    setMissed(logged.missed);
    tellMissed(logged.missed, groups);
    return logged.missed;
  }, setBusy);

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ headerLeft: () => <IconButton icon="chevron.left" label="Back" onPress={close} /> }} />
      <Thumbnails photos={photos} canAdd={photos.length < room} onAdd={addPhotos} onDelete={remove} />
      <PhotoPrivacyNotice />
      <PassageEditor passages={passages} onChange={setPassages} suggested={suggestion} />
      <Field
        label="What stood out to you?"
        value={note}
        onChangeText={setNote}
        placeholder="Optional"
        multiline
        maxLength={LIMITS.note}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />
      {sharing.controls}
      <Button label="Log" disabled={!sharing.ready || busy} busy={busy} onPress={log} style={{ marginTop: space.xl }} />
    </Screen>
  );
}
