import { useMemo, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { checkIn, undoCheckIn } from '../src/backend/checkins.ts';
import { LIMITS } from '../src/backend/types.ts';
import { BOOKS, findBook, formatPassage, makePassage, nextPassage, type Passage } from '../src/domain/passages.ts';
import { pickPhoto } from '../src/photo.ts';
import { useReady } from '../src/session.tsx';
import { radius, space } from '../src/theme.ts';
import { Button, Card, Field, Icon, Photo, Screen, SectionTitle, T, styles, useTheme } from '../src/ui.tsx';

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { palette } = useTheme();
  const btn = (delta: number, icon: 'minus' | 'plus', disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${delta > 0 ? 'up' : 'down'}`}
      disabled={disabled}
      onPress={() => onChange(value + delta)}
      onLongPress={() => onChange(delta > 0 ? Math.min(max, value + 10) : Math.max(min, value - 10))}
      style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: palette.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}
    >
      <Icon name={icon} size={16} />
    </Pressable>
  );
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T variant="label" color="inkSoft">{label}</T>
      <View style={[styles.row, { gap: space.md, marginTop: space.sm }]}>
        {btn(-1, 'minus', value <= min)}
        <T variant="heading" style={{ minWidth: 36, textAlign: 'center' }}>{value}</T>
        {btn(1, 'plus', value >= max)}
      </View>
    </View>
  );
}

export default function CheckInScreen() {
  const { readingBook, readingChapter } = useLocalSearchParams<{ readingBook?: string; readingChapter?: string }>();
  const { db, me, today, todayCheckIn, myCheckIns, groups, groupToday } = useReady();
  const { palette } = useTheme();
  const lastPassage = myCheckIns.find((c) => c.day !== today && c.passage)?.passage ?? null;
  const fromReader = readingBook && readingChapter && /^\d{1,3}$/.test(readingChapter)
    ? makePassage(readingBook, Number(readingChapter))
    : null;
  const start: Passage = fromReader ?? todayCheckIn?.passage ?? (lastPassage ? nextPassage(lastPassage) : { book: 'John', from: 1, to: 1 });

  const [withPassage, setWithPassage] = useState(Boolean(fromReader) || !todayCheckIn || Boolean(todayCheckIn.passage));
  const [book, setBook] = useState(start.book);
  const [query, setQuery] = useState<string | null>(null);
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [note, setNote] = useState(todayCheckIn?.note ?? '');
  const [photo, setPhoto] = useState<string | null>(todayCheckIn?.photo ?? null);
  const [share, setShare] = useState<string[]>(groups.map((g) => g.id));
  const [busy, setBusy] = useState<string | null>(null);

  const chapters = findBook(book)?.chapters ?? 1;
  const matches = useMemo(() => {
    if (query === null) return [];
    const q = query.trim().toLowerCase();
    return BOOKS.filter((b) => !q || b.name.toLowerCase().includes(q) || b.name.toLowerCase().replace(/\s/g, '').startsWith(q.replace(/\s/g, ''))).slice(0, 8);
  }, [query]);

  const chooseBook = (name: string) => {
    setBook(name);
    setQuery(null);
    setFrom(1);
    setTo(1);
  };

  const passage = withPassage ? makePassage(book, from, Math.max(from, to)) : null;

  const save = () =>
    act(async () => {
      await checkIn(db, me, { day: today, passage, note: note.trim() || null, photo }, share);
      router.back();
    }, (b) => setBusy(b ? 'save' : null));

  const addPhoto = (source: 'camera' | 'library') =>
    act(async () => {
      try {
        const p = await pickPhoto(source);
        if (p) setPhoto(p);
      } catch (e) {
        if (e instanceof Error && e.message === 'camera-permission') {
          Alert.alert('Camera access', 'Turn on camera access for Lamplight in the Settings app to take a photo here.');
          return;
        }
        throw e;
      }
    }, (b) => setBusy(b ? 'photo' : null));

  const undo = () =>
    confirm('Take back today’s check-in?', 'It comes off your groups and your streak goes back to yesterday’s count.', 'Take back', () =>
      act(async () => {
        const sharedIn = groups.filter((g) => (groupToday[g.id] ?? []).some((c) => c.uid === me)).map((g) => g.id);
        await undoCheckIn(db, me, today, sharedIn);
        router.back();
      }, (b) => setBusy(b ? 'undo' : null)),
    );

  return (
    <Screen padTop={false}>
      <Card>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T variant="bodyStrong">What did you read?</T>
          <Switch value={withPassage} onValueChange={setWithPassage} trackColor={{ true: palette.lamp }} accessibilityLabel="Include a passage" />
        </View>
        {withPassage ? (
          <>
            <Field
              label="Book"
              value={query ?? book}
              onFocus={() => setQuery('')}
              onChangeText={setQuery}
              onBlur={() => setTimeout(() => setQuery(null), 150)}
              placeholder="Search books"
              autoCorrect={false}
            />
            {matches.length > 0 ? (
              <View style={{ marginTop: space.xs, borderRadius: radius.md, overflow: 'hidden' }}>
                {matches.map((b) => (
                  <Pressable
                    key={b.name}
                    accessibilityRole="button"
                    onPress={() => chooseBook(b.name)}
                    style={({ pressed }) => [styles.row, { justifyContent: 'space-between', padding: space.md, backgroundColor: pressed ? palette.cardAlt : palette.card }]}
                  >
                    <T>{b.name}</T>
                    <T variant="caption" color="inkFaint">{b.chapters} ch</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {chapters > 1 ? (
              <View style={[styles.row, { marginTop: space.lg }]}>
                <Stepper label="From chapter" value={from} min={1} max={chapters} onChange={(n) => { setFrom(n); if (to < n) setTo(n); }} />
                <Stepper label="To chapter" value={Math.max(from, to)} min={from} max={chapters} onChange={setTo} />
              </View>
            ) : null}
            {passage ? <T variant="heading" align="center" color="lampText" style={{ marginTop: space.lg }}>{formatPassage(passage)}</T> : null}
          </>
        ) : (
          <T color="inkSoft" style={{ marginTop: space.sm }}>Your check-in counts for today with or without a passage.</T>
        )}
      </Card>

      <Field
        label="A thought to share (optional)"
        value={note}
        onChangeText={setNote}
        placeholder="What stood out to you?"
        multiline
        maxLength={LIMITS.note}
        style={{ minHeight: 110, textAlignVertical: 'top' }}
      />

      <SectionTitle>Photo (optional)</SectionTitle>
      {photo ? (
        <View>
          <Photo base64={photo} />
          <Button label="Remove photo" kind="quiet" onPress={() => setPhoto(null)} />
        </View>
      ) : (
        <View style={[styles.row, { gap: space.sm }]}>
          <Button label="Camera" icon="camera" kind="secondary" busy={busy === 'photo'} onPress={() => addPhoto('camera')} style={{ flex: 1 }} />
          <Button label="Library" icon="photo" kind="secondary" busy={busy === 'photo'} onPress={() => addPhoto('library')} style={{ flex: 1 }} />
        </View>
      )}

      {groups.length > 0 ? (
        <>
          <SectionTitle>Share with</SectionTitle>
          <Card>
            {groups.map((g) => (
              <View key={g.id} style={[styles.row, { justifyContent: 'space-between', paddingVertical: space.xs }]}>
                <T style={{ flex: 1 }} numberOfLines={1}>{g.name}</T>
                <Switch
                  value={share.includes(g.id)}
                  onValueChange={(on) => setShare((s) => (on ? [...s, g.id] : s.filter((x) => x !== g.id)))}
                  trackColor={{ true: palette.lamp }}
                  accessibilityLabel={`Share with ${g.name}`}
                />
              </View>
            ))}
            <T variant="caption" color="inkFaint" style={{ marginTop: space.sm }}>Friends see every check-in on your profile.</T>
          </Card>
        </>
      ) : null}

      <Button label={todayCheckIn ? 'Save changes' : 'Check in'} icon="checkmark" busy={busy === 'save'} onPress={save} style={{ marginTop: space.xl }} />
      {todayCheckIn ? <Button label="Take back today’s check-in" kind="danger" busy={busy === 'undo'} onPress={undo} style={{ marginTop: space.sm }} /> : null}
    </Screen>
  );
}
