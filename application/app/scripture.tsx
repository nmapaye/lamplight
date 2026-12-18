import { useEffect, useState } from 'react';
import { FlatList, Pressable, Share, Switch, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { act, messageFor } from '../src/act.ts';
import { BOOKS, makePassage, nextPassage, type Book } from '../src/domain/passages.ts';
import { readChapter, SCRIPTURE_EDITIONS, type ScriptureEdition } from '../src/scripture.ts';
import { ScripturePicker } from '../src/ScripturePicker.tsx';
import { savePrefs, usePrefs } from '../src/prefs.ts';
import { useSession } from '../src/session.tsx';
import { palette, radius, sizes, space } from '../src/theme.ts';
import { Button, Card, Field, Screen, T, styles } from '../src/ui.tsx';

type Mark = { highlight: boolean; note: string };
type ChapterMarks = Record<string, Mark>;

function VerseEditor({ reference, text, abbreviation, mark, save, close }: {
  reference: string;
  text: string;
  abbreviation: string;
  mark?: Mark;
  save: (value: Mark) => Promise<void>;
  close: () => void;
}) {
  const [highlight, setHighlight] = useState(mark?.highlight ?? false);
  const [note, setNote] = useState(mark?.note ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <Screen padTop={false}>
      <Card>
        <T variant="heading">{reference}</T>
        <T>{text}</T>
      </Card>
      <Card>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <T>Highlight verse</T>
          <Switch accessibilityLabel="Highlight verse" value={highlight} onValueChange={setHighlight} />
        </View>
        <Field label="Note on this device" multiline maxLength={1000} value={note} onChangeText={setNote} />
        <Button label="Save highlight and note" busy={busy} onPress={() => { void act(() => save({ highlight, note: note.trim() }), setBusy); }} />
      </Card>
      <Button label="Share verse" kind="secondary" onPress={() => { void act(() => Share.share({ message: `${reference} (${abbreviation})\n${text}` })); }} />
      <Button label="Back to chapter" kind="quiet" onPress={close} />
    </Screen>
  );
}

type Verse = [number, string];

const SUPERSCRIPT = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

function verseNumber(verse: number): string {
  return String(verse).split('').map((digit) => SUPERSCRIPT[Number(digit)]).join('');
}

/** The bundled editions mark verses. Wrap groups of complete verses into readable blocks. */
function readingBlocks(verses: readonly Verse[]): Verse[][] {
  const blocks: Verse[][] = [];
  let block: Verse[] = [];
  let length = 0;
  for (const verse of verses) {
    const text = verse[1].trim();
    if (!text) continue;
    block.push([verse[0], text]);
    length += text.length + 1;
    if ((length >= 285 && /[.!?;:]["'”’»)]*$/.test(text)) || length >= 520) {
      blocks.push(block);
      block = [];
      length = 0;
    }
  }
  if (block.length > 0) blocks.push(block);
  return blocks;
}

function Chapter({ book, chapter, edition, previous, next, choose, chooseEdition }: {
  book: Book;
  chapter: number;
  edition: ScriptureEdition;
  previous?: () => void;
  next?: () => void;
  choose: () => void;
  chooseEdition: () => void;
}) {
  const { status } = useSession();
  const [marks, setMarks] = useState<ChapterMarks>();
  const [markError, setMarkError] = useState<string>();
  const [selectedVerse, setSelectedVerse] = useState<[number, string]>();
  const name = `${book.name} ${chapter}`;
  const { abbreviation } = SCRIPTURE_EDITIONS[edition];
  const storageKey = `lamplight:scripture:${edition}:${name}`;

  useEffect(() => {
    let active = true;
    async function readMarks() {
      try {
        const saved = await AsyncStorage.getItem(storageKey);
        if (active) setMarks(saved ? JSON.parse(saved) as ChapterMarks : {});
      } catch (failure) {
        if (active) setMarkError(messageFor(failure));
      }
    }
    void readMarks();
    return () => { active = false; };
  }, [storageKey]);

  if (selectedVerse && marks) {
    const [number, text] = selectedVerse;
    return (
      <VerseEditor
        reference={`${name}:${number}`}
        text={text}
        abbreviation={abbreviation}
        mark={marks[number]}
        save={async (mark) => {
          const updated = { ...marks };
          if (mark.highlight || mark.note) updated[number] = mark;
          else delete updated[number];
          await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
          setMarks(updated);
          setSelectedVerse(undefined);
        }}
        close={() => setSelectedVerse(undefined)}
      />
    );
  }

  const openVerse = (verse: Verse) => {
    const [number, text] = verse;
    if (marks) setSelectedVerse(verse);
    else void act(() => Share.share({ message: `${name}:${number} (${abbreviation})\n${text}` }));
  };

  return (
    <FlatList
      data={readingBlocks(readChapter(edition, book, chapter))}
      keyExtractor={(block) => String(block[0][0])}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xl }}
      // Starts below the see-through header, as Screen does.
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={
        <View style={{ marginBottom: space.sm }}>
          <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }]}>
            <Button label={name} icon="book.closed" kind="secondary" onPress={choose} style={{ paddingHorizontal: space.lg }} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Bible translation, ${abbreviation}`}
              onPress={chooseEdition}
              style={({ pressed }) => [
                { minHeight: sizes.touch, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.round, backgroundColor: palette.skyTint },
                pressed && styles.pressed,
              ]}
            >
              <T variant="captionStrong" color="skyText">{abbreviation}</T>
            </Pressable>
          </View>
          {markError ? <T color="textSecondary">{markError}</T> : null}
        </View>
      }
      renderItem={({ item: block }) => (
        <View style={{ marginBottom: space.lg }}>
          <T
            variant="scripture"
            accessibilityActions={block.map(([number]) => ({ name: String(number), label: `Verse ${number} options` }))}
            onAccessibilityAction={({ nativeEvent }) => {
              const verse = block.find(([number]) => String(number) === nativeEvent.actionName);
              if (verse) openVerse(verse);
            }}
          >
            {block.map((verse, index) => (
              <T
                key={verse[0]}
                variant="scripture"
                accessibilityRole="button"
                onPress={() => openVerse(verse)}
                style={marks?.[verse[0]]?.highlight ? { backgroundColor: palette.track } : undefined}
              >
                {index > 0 ? ' ' : ''}
                {/* A no-break space keeps the number on its verse's first line. */}
                <T variant="verseNumber" color="accent">{`${verseNumber(verse[0])}\u00A0`}</T>{verse[1]}
              </T>
            ))}
          </T>
          {block.map(([number, text]) => marks?.[number]?.note ? (
            <T key={number} variant="caption" color="textSecondary" onPress={() => openVerse([number, text])} style={{ marginTop: space.xs }}>
              {`${number} · ${marks[number].note}`}
            </T>
          ) : null)}
        </View>
      )}
      ListFooterComponent={
        <View>
          {status === 'ready' ? (
            <Button
              label="Log this chapter"
              kind="secondary"
              onPress={() => router.push({ pathname: '/check-in', params: { readingBook: book.name, readingChapter: String(chapter) } })}
            />
          ) : null}
          <View style={[styles.row, { justifyContent: 'space-between', gap: space.sm }]}>
            <Button label="Previous chapter" kind="quiet" disabled={!previous} onPress={() => previous?.()} />
            <Button label="Next chapter" kind="quiet" disabled={!next} onPress={() => next?.()} />
          </View>
        </View>
      }
    />
  );
}

export default function ScriptureScreen() {
  // `choose=1` opens on the book list, for Main's "Choose book and chapter".
  const params = useLocalSearchParams<{ book?: string; chapter?: string; choose?: string }>();
  const [location, setLocation] = useState(() => {
    const opened = params.book && params.chapter ? makePassage(params.book, Number(params.chapter)) : null;
    return opened ?? { book: 'John', from: 1, to: 1 };
  });
  // The translation is a setting, shared with Settings and kept on the phone.
  const edition = usePrefs().translation;
  const setEdition = (next: ScriptureEdition) => void savePrefs({ translation: next });
  const [choosingEdition, setChoosingEdition] = useState(false);
  const [choosing, setChoosing] = useState(params.choose === '1');
  const bookIndex = BOOKS.findIndex((book) => book.name === location.book);
  const book = BOOKS[bookIndex];
  const chapter = location.from;

  function previousChapter() {
    if (chapter > 1) {
      setLocation({ book: book.name, from: chapter - 1, to: chapter - 1 });
    } else {
      const previous = BOOKS[bookIndex - 1];
      if (previous) setLocation({ book: previous.name, from: previous.chapters, to: previous.chapters });
    }
  }

  if (choosingEdition) {
    return (
      <Screen padTop={false}>
        <T variant="heading">Bible translation</T>
        {(Object.keys(SCRIPTURE_EDITIONS) as ScriptureEdition[]).map((key) => (
          <Button
            key={key}
            label={SCRIPTURE_EDITIONS[key].title}
            kind={key === edition ? 'primary' : 'secondary'}
            onPress={() => { setEdition(key); setChoosingEdition(false); }}
          />
        ))}
        <Button label="Back to chapter" kind="quiet" onPress={() => setChoosingEdition(false)} />
      </Screen>
    );
  }

  if (choosing) {
    return (
      <ScripturePicker
        currentBook={book.name}
        currentChapter={chapter}
        onSelect={(nextBook, nextChapter) => {
          setLocation({ book: nextBook, from: nextChapter, to: nextChapter });
          setChoosing(false);
        }}
        onDismiss={() => setChoosing(false)}
      />
    );
  }

  return (
    <Chapter
      key={`${edition}:${book.name}:${chapter}`}
      book={book}
      chapter={chapter}
      edition={edition}
      previous={bookIndex === 0 && chapter === 1 ? undefined : previousChapter}
      next={bookIndex === BOOKS.length - 1 && chapter === book.chapters ? undefined : () => setLocation(nextPassage(location))}
      choose={() => setChoosing(true)}
      chooseEdition={() => setChoosingEdition(true)}
    />
  );
}
