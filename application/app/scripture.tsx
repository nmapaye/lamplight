import { useEffect, useState } from 'react';
import { FlatList, Pressable, Share, Switch, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { act, messageFor } from '../src/act.ts';
import { BOOKS, nextPassage, type Book } from '../src/domain/passages.ts';
import { readChapter, SCRIPTURE_EDITIONS, type ScriptureEdition } from '../src/scripture.ts';
import { useSession } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Card, Field, Screen, T, styles, useTheme } from '../src/ui.tsx';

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

function Chapter({ book, chapter, edition, previous, next, choose, chooseEdition }: {
  book: Book;
  chapter: number;
  edition: ScriptureEdition;
  previous?: () => void;
  next?: () => void;
  choose: () => void;
  chooseEdition: () => void;
}) {
  const { palette } = useTheme();
  const { status } = useSession();
  const [marks, setMarks] = useState<ChapterMarks>();
  const [markError, setMarkError] = useState<string>();
  const [selectedVerse, setSelectedVerse] = useState<[number, string]>();
  const name = `${book.name} ${chapter}`;
  const { title, abbreviation } = SCRIPTURE_EDITIONS[edition];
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

  return (
    <FlatList
      data={readChapter(edition, book, chapter).filter(([, text]) => text)}
      keyExtractor={([number]) => String(number)}
      contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.xl }}
      ListHeaderComponent={
        <View>
          <T variant="heading">{name}</T>
          <Button label={title} kind="quiet" onPress={chooseEdition} />
          {markError ? <T color="inkSoft">{markError}</T> : null}
          <Button label="Choose book and chapter" kind="secondary" onPress={choose} />
        </View>
      }
      renderItem={({ item }) => {
        const [number, text] = item;
        const mark = marks?.[number];
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityHint={marks ? 'Opens note, highlight, and share options' : 'Opens the share sheet'}
            onPress={() => {
              if (marks) setSelectedVerse(item);
              else void act(() => Share.share({ message: `${name}:${number} (${abbreviation})\n${text}` }));
            }}
            style={{ paddingVertical: space.sm, backgroundColor: mark?.highlight ? palette.cardAlt : undefined }}
          >
            <T><T variant="caption" color="inkSoft">{number} </T>{text}</T>
            {mark?.note ? <T variant="caption" color="inkSoft" style={{ marginTop: space.xs }}>{mark.note}</T> : null}
          </Pressable>
        );
      }}
      ListFooterComponent={
        <View>
          {status === 'ready' ? (
            <Button
              label="Check in with this chapter"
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
  const [location, setLocation] = useState({ book: 'John', from: 1, to: 1 });
  const [edition, setEdition] = useState<ScriptureEdition>('webp');
  const [choosingEdition, setChoosingEdition] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [selectedBook, setSelectedBook] = useState<string>();
  const [search, setSearch] = useState('');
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
    const selected = BOOKS.find((entry) => entry.name === selectedBook);
    return (
      <Screen padTop={false}>
        {selected ? (
          <>
            <Button label="All books" kind="quiet" onPress={() => setSelectedBook(undefined)} />
            <Card>
              <T variant="heading">{selected.name}</T>
              <View style={[styles.row, { gap: space.xs, flexWrap: 'wrap' }]}>
                {Array.from({ length: selected.chapters }, (_, index) => index + 1).map((number) => (
                  <Pressable
                    key={number}
                    accessibilityRole="button"
                    accessibilityLabel={`${selected.name}, chapter ${number}`}
                    style={{ minWidth: 40, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}
                    onPress={() => {
                      setLocation({ book: selected.name, from: number, to: number });
                      setChoosing(false);
                    }}
                  >
                    <T color="lampText">{number}</T>
                  </Pressable>
                ))}
              </View>
            </Card>
          </>
        ) : (
          <>
            <Field label="Find a book" value={search} onChangeText={setSearch} autoCorrect={false} />
            <Button label="Back to chapter" kind="quiet" onPress={() => setChoosing(false)} />
            {BOOKS.filter((entry) => entry.name.toLowerCase().includes(search.trim().toLowerCase())).map((entry) => (
              <Card key={entry.name} onPress={() => setSelectedBook(entry.name)}>
                <T variant="bodyStrong">{entry.name}</T>
              </Card>
            ))}
          </>
        )}
      </Screen>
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
      choose={() => { setSearch(''); setSelectedBook(undefined); setChoosing(true); }}
      chooseEdition={() => setChoosingEdition(true)}
    />
  );
}
