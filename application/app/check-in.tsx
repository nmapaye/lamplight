import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { getMyCheckIn } from '../src/backend/checkins.ts';
import { LIMITS, type CheckIn } from '../src/backend/types.ts';
import { addDays, type DayKey } from '../src/domain/dates.ts';
import { makePassage, type Passage } from '../src/domain/passages.ts';
import { PassageEditor, suggestedReading } from '../src/PassagePicker.tsx';
import { choosePhoto } from '../src/photo.ts';
import { dataUri } from '../src/phonePhotos.ts';
import { useCheckInSharing } from '../src/CheckInSharing.tsx';
import { PhotoPrivacyNotice } from '../src/PhotoPrivacyNotice.tsx';
import { logQuietTime, photosToEdit, takeBackQuietTime, tellMissed, useLogScreen, type EditPhoto } from '../src/quietTime.ts';
import { useReady } from '../src/session.tsx';
import { palette, space } from '../src/theme.ts';
import { Button, Field, GlassFill, Icon, Photo, Screen, SectionTitle, Segmented, T, styles } from '../src/ui.tsx';

/** The remove button on a photo. */
const REMOVE = 24;

/** A day's quiet time as read from the server, none, or that it couldn't be read. */
type Stored = { day: DayKey; checkIn: CheckIn | null } | { day: DayKey; failed: true };

export default function CheckInScreen() {
  const { db, me, today, myCheckIns, groups } = useReady();
  const { plan: planGroup, readingBook, readingChapter } = useLocalSearchParams<{
    plan?: string;
    readingBook?: string;
    readingChapter?: string;
  }>();
  const { stillHere, saving } = useLogScreen();
  const yesterday = addDays(today, -1);
  const [day, setDay] = useState<DayKey>(today);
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
      // Photos come from this phone, or the server while they're shared.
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
    if (day !== today) return kept;
    if (!fromReader) return base ? kept : suggestion;
    const already = kept.some((p) => p.book === fromReader.book && p.from <= fromReader.from && fromReader.from <= p.to);
    return already ? kept : [...kept, fromReader].slice(0, LIMITS.passages);
  };
  const passages = edits.passages ?? startingPassages();
  const note = edits.note ?? base?.note ?? '';
  const [busy, setBusy] = useState<string | null>(null);
  // Log taps without a passage, to point at the Passage section.
  // Keep privacy edits available on existing entries saved without a passage.
  // A cached entry alone is not enough to waive the new-entry requirement.
  const needsPassage = passages.length === 0 && ready?.checkIn?.passages.length !== 0;
  const [attention, setAttention] = useState(0);

  const sharing = useCheckInSharing(day, !!busy);

  const switchDay = (next: DayKey) => {
    if (busy || next === day) return;
    setStored(null);
    setPhotos([]);
    sharing.resetDay();
    setDay(next);
    setEdits({});
  };

  const save = () => sharing.submit(async value => {
    const logged = await saving(() => logQuietTime(db, me, { day, passages, note: note.trim() || null, photos }, value));
    if (logged.missed.length === 0) {
      if (stillHere()) router.back();
      return logged.missed;
    }
    // Saved, but not everywhere: the screen now shows what's saved, to try those groups again.
    setEdits({ passages, note });
    setPhotos(logged.photos);
    tellMissed(logged, groups);
    return logged.missed;
  }, (b) => setBusy(b ? 'save' : null));

  const addPhoto = (source: 'camera' | 'library') =>
    act(async () => {
      const p = await choosePhoto(source);
      if (p) setPhotos((list) => [...list, { uri: dataUri(p) }].slice(0, LIMITS.photos));
    }, (b) => setBusy(b ? 'photo' : null));

  const undo = () =>
    confirm(`Take back ${day === today ? 'today’s' : 'yesterday’s'} quiet time?`, 'It comes off your groups and your streak is counted again.', 'Take back', () =>
      act(async () => {
        await takeBackQuietTime(db, me, day, groups.map((g) => g.id));
        if (stillHere()) router.back();
      }, (b) => setBusy(b ? 'undo' : null)),
    );

  return (
    <Screen padTop={false}>
      <Segmented
        value={day}
        options={[
          { value: today, label: 'Today' },
          { value: yesterday, label: 'Yesterday' },
        ]}
        onChange={switchDay}
      />
      {day === yesterday && !existing ? (
        <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>Forgot to check in yesterday? Add it here and your streak counts it.</T>
      ) : null}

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

      <SectionTitle>Photos</SectionTitle>
      <PhotoPrivacyNotice />
      {ready && photos.length ? (
        <View style={[styles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
          {photos.map((p, i) => (
            <View key={`${i}-${p.slot ?? 'new'}-${p.uri.length}`} style={{ flex: 1 }}>
              <Photo uri={p.uri} height={photos.length === 1 ? 220 : 150} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
                hitSlop={8}
                onPress={() => setPhotos((list) => list.filter((_, j) => j !== i))}
                style={{ position: 'absolute', top: space.xs, right: space.xs, borderRadius: REMOVE / 2, width: REMOVE, height: REMOVE, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
              >
                <GlassFill corner={REMOVE / 2} dark interactive tint={palette.scrim} fallback={palette.scrim} />
                <Icon name="xmark" size={12} color="surface" />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {ready && photos.length < LIMITS.photos ? (
        <View style={[styles.row, { gap: space.sm, marginTop: photos.length ? space.sm : 0 }]}>
          <Button label="Camera" icon="camera" kind="secondary" busy={busy === 'photo'} onPress={() => addPhoto('camera')} style={{ flex: 1 }} />
          <Button label="Library" icon="photo" kind="secondary" busy={busy === 'photo'} onPress={() => addPhoto('library')} style={{ flex: 1 }} />
        </View>
      ) : null}

      {sharing.controls}

      {failed ? (
        <View style={[styles.row, { gap: space.sm, marginTop: space.xl }]}>
          <T color="textSecondary" style={{ flex: 1 }}>Couldn’t load this day’s quiet time.</T>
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
        disabled={!ready || !sharing.ready || !!busy || needsPassage}
        onDisabledPress={ready && sharing.ready && !busy && needsPassage ? () => setAttention((n) => n + 1) : undefined}
        onPress={save}
        style={{ marginTop: failed ? space.sm : space.xl }}
      />
      {existing ? <Button label={`Take back ${day === today ? 'today’s' : 'yesterday’s'} quiet time`} kind="danger" busy={busy === 'undo'} disabled={!!busy || !ready} onPress={undo} style={{ marginTop: space.sm }} /> : null}
    </Screen>
  );
}
