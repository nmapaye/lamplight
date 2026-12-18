// Log quiet time, after the camera: the photos (tap one to delete it, "+" for more), the passage,
// what stood out to you, then Log. Logging counts toward your streak and your groups' days.
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { confirm } from '../src/act.ts';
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
import { Button, Field, Icon, IconButton, Screen, T, styles } from '../src/ui.tsx';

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
  const addingTo = start.mode === 'add' ? existing : null;
  const room = LIMITS.photos;
  const [photos, setPhotos] = useState<EditPhoto[]>(() => start.photos.map(p => ({ uri: dataUri(p) })));
  const [loading, setLoading] = useState<'loading' | 'ready' | 'failed'>(addingTo ? 'loading' : 'ready');
  const [attempt, setAttempt] = useState(0);
  // Show the full set before Log. Never fetch and prepend unseen photos during the save.
  useEffect(() => {
    if (!addingTo) return;
    let live = true;
    photosToEdit(db, me, addingTo).then(kept => {
      if (!live) return;
      if (kept.length !== photoTotal(addingTo) || kept.length + start.photos.length > room) {
        setLoading('failed');
        return;
      }
      setPhotos([...kept, ...start.photos.map(p => ({ uri: dataUri(p) }))]);
      setLoading('ready');
    }, () => { if (live) setLoading('failed'); });
    return () => { live = false; };
  }, [addingTo, attempt, db, me, room, start.photos]);
  const [passages, setPassages] = useState<Passage[]>(existing?.passages ?? []);
  const [note, setNote] = useState(existing?.note ?? '');
  const [busy, setBusy] = useState(false);
  // Log taps without a passage, to point at the Passage section.
  const [attention, setAttention] = useState(0);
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
    const logged = await saving(() => logQuietTime(
      db,
      me,
      { day: start.day, passages, note: note.trim() || null, photos, addingTo: missed.length ? null : addingTo },
      value,
    ));
    if (logged.missed.length === 0) {
      if (stillHere()) router.back();
      return logged.missed;
    }
    setPhotos(logged.photos);
    setMissed(logged.missed);
    tellMissed(logged, groups);
    return logged.missed;
  }, setBusy);

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ headerLeft: () => <IconButton icon="chevron.left" label="Back" onPress={close} /> }} />
      {loading === 'ready' ? (
        <Thumbnails photos={photos} canAdd={!busy && photos.length < room} onAdd={addPhotos} onDelete={remove} />
      ) : loading === 'loading' ? <T>Loading saved photos…</T> : (
        <>
          <T>Couldn’t load all the saved photos. Try again or go back to review today’s entry.</T>
          <Button label="Retry photos" kind="quiet" onPress={() => { setLoading('loading'); setAttempt(n => n + 1); }} />
        </>
      )}
      <PhotoPrivacyNotice />
      <PassageEditor passages={passages} onChange={setPassages} suggested={suggestion} attention={attention} />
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
      <Button
        label="Log"
        busy={busy}
        disabled={loading !== 'ready' || !sharing.ready || passages.length === 0}
        onDisabledPress={passages.length === 0 ? () => setAttention((n) => n + 1) : undefined}
        onPress={log}
        style={{ marginTop: space.xl }}
      />
    </Screen>
  );
}
