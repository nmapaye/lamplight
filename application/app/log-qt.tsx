// Log quiet time, after the camera: the photos (tap one to delete it, "+" for more), the passage,
// what stood out to you, then Log. Logging counts toward your streak and your groups' days.
import { useEffect, useState } from 'react';
import { Stack, router } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { LIMITS, type CheckIn } from '../src/backend/types.ts';
import { logDraft, takeMorePhotos, type LogDraft } from '../src/capture.ts';
import type { Passage } from '../src/domain/passages.ts';
import { PassageEditor, suggestedReading } from '../src/PassagePicker.tsx';
import { dataUri } from '../src/phonePhotos.ts';
import { PhotoStrip } from '../src/PhotoStrip.tsx';
import { PhotoPrivacyNotice } from '../src/PhotoPrivacyNotice.tsx';
import { SharedLine } from '../src/SharedLine.tsx';
import { logQuietTime, photosToEdit, photoTotal, tellMissed, useLogScreen, type EditPhoto } from '../src/quietTime.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Field, IconButton, Screen, T } from '../src/ui.tsx';

export default function LogQtScreen() {
  const [start] = useState(logDraft);
  useEffect(() => {
    // Nothing to log, for example after the app reloaded on this screen.
    if (!start) router.back();
  }, [start]);
  return start ? <LogQt start={start} /> : null;
}

function LogQt({ start }: { start: LogDraft }) {
  const { db, me, today, groups, myCheckIns } = useReady();
  const { stillHere, saving } = useLogScreen();
  const existing: CheckIn | null = start.existing;
  // A new one left open past midnight is today's. Adding to a day's entry stays with that day.
  const day = existing ? start.day : today;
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
  const suggestion = suggestedReading(groups, myCheckIns, day)[0] ?? null;

  const addPhotos = async () => {
    const more = await takeMorePhotos(room - photos.length);
    if (more.length) setPhotos((list) => [...list, ...more.map((p) => ({ uri: dataUri(p) }))].slice(0, room));
  };

  const remove = (index: number) => setPhotos((list) => list.filter((_, i) => i !== index));

  // Once a Log has saved it, there's nothing to discard.
  const close = () =>
    missed.length ? router.back() : confirm('Discard this quiet time?', 'Nothing has been logged yet.', 'Discard', () => router.back());

  const log = () => act(async () => {
    const logged = await saving(() => logQuietTime(
      db,
      me,
      { day, passages, note: note.trim() || null, photos, addingTo: missed.length ? null : addingTo },
    ));
    if (logged.missed.length === 0) {
      if (stillHere()) router.back();
      return;
    }
    setPhotos(logged.photos);
    setMissed(logged.missed);
    tellMissed(logged, groups);
  }, setBusy);

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ headerLeft: () => <IconButton icon="chevron.left" label="Back" onPress={close} /> }} />
      {loading === 'ready' ? (
        <PhotoStrip photos={photos} canAdd={!busy && photos.length < room} onAdd={addPhotos} onDelete={remove} />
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
      <Button
        label="Log"
        busy={busy}
        disabled={loading !== 'ready' || passages.length === 0}
        onDisabledPress={passages.length === 0 ? () => setAttention((n) => n + 1) : undefined}
        onPress={log}
        style={{ marginTop: space.xl }}
      />
      <SharedLine />
    </Screen>
  );
}
