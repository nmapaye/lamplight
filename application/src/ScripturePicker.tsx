// Choosing a book and chapter in the Bible reader: search across both testaments ("Psalm 150"
// opens that chapter), or pick Old or New, a book, then a chapter from a grid.
import { useMemo, useState } from 'react';
import { FlatList, PixelRatio, Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import {
  chapterGridColumns,
  chapterNumbers,
  filterBooks,
  findBook,
  quickJumpTarget,
  type Book,
  type Testament,
} from './domain/passages.ts';
import { margin, palette, radius, sizes, space } from './theme.ts';
import { Button, Chevron, Chip, Divider, Icon, Segmented, T, styles } from './ui.tsx';

const TESTAMENTS = [
  { value: 'OT', label: 'Old Testament' },
  { value: 'NT', label: 'New Testament' },
] as const;

const GAP = space.sm;

function chapterLabel(count: number) {
  return `${count} ${count === 1 ? 'chapter' : 'chapters'}`;
}

function Chapters({ book, current, onSelect, onBack }: {
  book: Book;
  current?: number;
  onSelect: (chapter: number) => void;
  onBack: () => void;
}) {
  const { width } = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();
  const contentWidth = Math.max(240, width - margin * 2);
  const columns = chapterGridColumns(contentWidth, fontScale);
  const tileWidth = Math.floor((contentWidth - GAP * (columns - 1)) / columns);
  const tileHeight = Math.max(sizes.touch, Math.ceil(40 * Math.min(fontScale, 2.5)));

  return (
    <FlatList
      key={`grid-${columns}`}
      data={chapterNumbers(book)}
      numColumns={columns}
      keyExtractor={(item) => String(item)}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: margin, paddingTop: space.md, paddingBottom: space.xxl, gap: GAP }}
      columnWrapperStyle={{ gap: GAP }}
      ListHeaderComponent={
        <View style={{ marginBottom: space.sm }}>
          <Button label="All books" kind="quiet" icon="chevron.left" onPress={onBack} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          <T variant="heading">{book.name}</T>
          <T variant="caption" color="textSecondary">{chapterLabel(book.chapters)}</T>
        </View>
      }
      renderItem={({ item }) => {
        const on = item === current;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${book.name} ${item}${on ? ', reading now' : ''}`}
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(item)}
            style={({ pressed }) => [
              {
                width: tileWidth,
                minHeight: tileHeight,
                borderRadius: radius.control,
                borderWidth: 1,
                borderColor: on ? palette.accent : palette.border,
                backgroundColor: on ? palette.accent : palette.surface,
                alignItems: 'center',
                justifyContent: 'center',
              },
              pressed && styles.pressed,
            ]}
          >
            <T variant="bodyStrong" color={on ? 'onAccent' : 'textPrimary'} style={{ fontVariant: ['tabular-nums'] }}>{item}</T>
          </Pressable>
        );
      }}
    />
  );
}

export function ScripturePicker({ currentBook, currentChapter, onSelect, onDismiss }: {
  currentBook: string;
  currentChapter: number;
  onSelect: (book: string, chapter: number) => void;
  onDismiss: () => void;
}) {
  const [testament, setTestament] = useState<Testament>(() => findBook(currentBook)?.testament ?? 'NT');
  const [search, setSearch] = useState('');
  const [opened, setOpened] = useState<string | null>(null);
  const books = useMemo(() => filterBooks(search, testament), [search, testament]);
  const jump = useMemo(() => quickJumpTarget(search), [search]);
  const searching = search.trim().length > 0;
  const openedBook = opened ? findBook(opened) : undefined;

  if (openedBook) {
    return (
      <Chapters
        book={openedBook}
        current={openedBook.name === currentBook ? currentChapter : undefined}
        onSelect={(chapter) => onSelect(openedBook.name, chapter)}
        onBack={() => setOpened(null)}
      />
    );
  }

  return (
    <FlatList
      data={books}
      keyExtractor={(item) => item.name}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: margin, paddingTop: space.md, paddingBottom: space.xxl }}
      ItemSeparatorComponent={Divider}
      ListHeaderComponent={
        <View style={{ marginBottom: space.sm }}>
          <View style={[styles.row, styles.field, { paddingVertical: 0, gap: space.sm }]}>
            <Icon name="magnifyingglass" size={16} color="iconInactive" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search, or type Psalm 150"
              placeholderTextColor={palette.iconInactive}
              selectionColor={palette.accent}
              accessibilityLabel="Search books of the Bible"
              autoCorrect={false}
              autoCapitalize="words"
              returnKeyType="go"
              onSubmitEditing={() => {
                if (jump) onSelect(jump.book.name, jump.chapter);
                else if (books.length === 1) setOpened(books[0].name);
              }}
              style={{ flex: 1, fontSize: 16, color: palette.textPrimary, minHeight: sizes.touch }}
            />
            {searching ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={space.sm} onPress={() => setSearch('')}>
                <Icon name="xmark.circle.fill" size={18} color="iconInactive" />
              </Pressable>
            ) : null}
          </View>
          {searching ? null : <Segmented value={testament} options={TESTAMENTS} onChange={setTestament} />}
          {jump ? (
            <Button label={`Open ${jump.book.name} ${jump.chapter}`} icon="arrow.right" onPress={() => onSelect(jump.book.name, jump.chapter)} style={{ marginTop: space.md }} />
          ) : null}
          <Button label={`Back to ${currentBook} ${currentChapter}`} kind="quiet" onPress={onDismiss} style={{ alignSelf: 'flex-start', paddingHorizontal: 0, marginTop: space.sm }} />
        </View>
      }
      ListEmptyComponent={<T color="textSecondary" align="center" style={{ marginTop: space.xl }}>{`No book matches “${search.trim()}”.`}</T>}
      renderItem={({ item }) => {
        const on = item.name === currentBook;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${chapterLabel(item.chapters)}${on ? ', reading now' : ''}`}
            onPress={() => {
              if (item.chapters === 1) onSelect(item.name, 1);
              else setOpened(item.name);
            }}
            style={({ pressed }) => [styles.row, { minHeight: sizes.touch + space.sm, gap: space.md }, pressed && styles.pressed]}
          >
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong">{item.name}</T>
              <T variant="caption" color="textSecondary">{chapterLabel(item.chapters)}</T>
            </View>
            {on ? <Chip label={`Reading ${currentChapter}`} tone="accent" /> : null}
            <Chevron />
          </Pressable>
        );
      }}
    />
  );
}
