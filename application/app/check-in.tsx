import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { getMyCheckIn } from '../src/backend/checkins.ts';
import { LIMITS, type CheckIn } from '../src/backend/types.ts';
import type { DayKey } from '../src/domain/dates.ts';
import { makePassage, type Passage } from '../src/domain/passages.ts';
import { PassageEditor, suggestedReading } from '../src/PassagePicker.tsx';
import { dataUri } from '../src/phonePhotos.ts';
import { takeMorePhotos } from '../src/capture.ts';
import { PhotoStrip } from '../src/PhotoStrip.tsx';
import { PhotoPrivacyNotice } from '../src/PhotoPrivacyNotice.tsx';
import { SharedLine } from '../src/SharedLine.tsx';
import { logQuietTime, photosToEdit, takeBackQuietTime, tellMissed, useLogScreen, type EditPhoto } from '../src/quietTime.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Field, Screen, T, styles } from '../src/ui.tsx';

/** A day's quiet time as read from the server, none, or that it couldn't be read. */
type Stored = { day: DayKey; checkIn: CheckIn | null } | { day: DayKey; failed: true };

// Today's quiet time: log it without the camera, change it or take it back. Only today's: once
// the day is over it stays as it is.
export default function CheckInScreen() {
  const { db, me, today, myCheckIns, groups } = useReady();
  const { plan: planGroup, readingBook, readingChapter } = useLocalSearchParams<{
    plan?: string;
    readingBook?: string;
    readingChapter?: string;
  }>();
  const { stillHere, saving } = useLogScreen();
  const day = today;
  // Opened from the Bible reader with the chapter just read.
  const fromReader = readingBook && readingChapter && /^\d{1,3}$/.test(readingChapter)
    ? makePassage(readingBook, Number(readingChapter))
    : null;

  const suggestion = suggestedReading(groups, myCheckIns, day, planGroup);

  // The day's quiet time and its photos, read fresh. The app's own list may not have it yet,
  // for example when a reminder opens the app here, and saving before it's read could replace it.
  const [stored, setStored] = useState<Stored | null>(null);
  const [photos, setPhotos] = useState<EditPhoto[]>([]);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      const found = await getMyCheckIn(db, me, day);
      // Load the exact shared photos before enabling edits.
      return { found, kept: await photosToEdit(db, me, found) };
    })().then(
      ({ found, kept }) => {
        if (!live) return;
        setPhotos(kept);
        setStored({ day, checkIn: found });
      },
      () => {
        if (live) setStored({ day, failed: true });
      },
    );
    return () => {
      live = false;
    };
  }, [db, me, day, attempt]);
  const ready = stored?.day === day && 'checkIn' in stored ? stored : null;
  const failed = stored?.day === day && 'failed' in stored;
  const cached = myCheckIns.find((c) => c.day === day) ?? null;
  // What the fields start from: the stored quiet time once it's read, the app's copy until then.
  const base = ready ? ready.checkIn : cached;
  // The app's copy also has it straight after a save on this screen.
  const existing = base ?? cached;

  // What you've changed. The other fields follow `base`, so they fill in when it's read.
  const [edits, setEdits] = useState<{ passages?: Passage[]; note?: string }>({});
  const startingPassages = (): Passage[] => {
    const kept = base?.passages ?? [];
    if (!fromReader) return base ? kept : suggestion;
    const already = kept.some((p) => p.book === fromReader.book && p.from <= fromReader.from && fromReader.from <= p.to);
    return already ? kept : [...kept, fromReader].slice(0, LIMITS.passages);
  };
  const passages = edits.passages ?? startingPassages();
  const note = edits.note ?? base?.note ?? '';
  const [busy, setBusy] = useState<string | null>(null);
  // Log taps without a passage, to point at the Passage section.
  // An entry already saved without one can still be changed.
  // A cached entry alone is not enough to waive the new-entry requirement.
  const needsPassage = passages.length === 0 && ready?.checkIn?.passages.length !== 0;
  const [attention, setAttention] = useState(0);

  const save = () => act(async () => {
    const logged = await saving(() => logQuietTime(db, me, { day, passages, note: note.trim() || null, photos }));
    if (logged.missed.length === 0) {
      if (stillHere()) router.back();
      return;
    }
    // Saved, but not everywhere: the screen now shows what's saved, to try those groups again.
    setEdits({ passages, note });
    setPhotos(logged.photos);
    tellMissed(logged, groups);
  }, (b) => setBusy(b ? 'save' : null));

  const addPhotos = async () => {
    const more = await takeMorePhotos(LIMITS.photos - photos.length);
    if (more.length) setPhotos((list) => [...list, ...more.map((p) => ({ uri: dataUri(p) }))].slice(0, LIMITS.photos));
  };

  const undo = () =>
    confirm('Take back today’s quiet time?', 'It comes off your groups and your streak is counted again.', 'Take back', () =>
      act(async () => {
        await takeBackQuietTime(db, me, day, groups.map((g) => g.id));
        if (stillHere()) router.back();
      }, (b) => setBusy(b ? 'undo' : null)),
    );

  return (
    <Screen padTop={false}>
      {ready ? (
        <PhotoStrip photos={photos} canAdd={!busy && photos.length < LIMITS.photos} onAdd={addPhotos} onDelete={(index) => setPhotos((list) => list.filter((_, i) => i !== index))} />
      ) : failed ? null : <T color="textSecondary">Loading today’s entry…</T>}
      <PhotoPrivacyNotice />

      <PassageEditor passages={passages} onChange={(next) => setEdits((e) => ({ ...e, passages: next }))} suggested={suggestion[0] ?? null} attention={attention} />

      <Field
        label="What stood out to you?"
        value={note}
        onChangeText={(next) => setEdits((e) => ({ ...e, note: next }))}
        placeholder="Optional"
        multiline
        maxLength={LIMITS.note}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />

      {failed ? (
        <View style={[styles.row, { gap: space.sm, marginTop: space.xl }]}>
          <T color="textSecondary" style={{ flex: 1 }}>Couldn’t load today’s quiet time.</T>
          <Button
            label="Try again"
            kind="quiet"
            onPress={() => {
              setStored(null);
              setAttempt((n) => n + 1);
            }}
          />
        </View>
      ) : null}
      <Button
        label={existing ? 'Save changes' : 'Log'}
        icon="checkmark"
        busy={busy === 'save'}
        disabled={!ready || !!busy || needsPassage}
        onDisabledPress={ready && !busy && needsPassage ? () => setAttention((n) => n + 1) : undefined}
        onPress={save}
        style={{ marginTop: failed ? space.sm : space.xl }}
      />
      <SharedLine />
      {existing ? <Button label="Take back today’s quiet time" kind="danger" busy={busy === 'undo'} disabled={!!busy || !ready} onPress={undo} style={{ marginTop: space.sm }} /> : null}
    </Screen>
  );
}
