import { useMemo, useState } from 'react';
import {
  FlatList,
  PixelRatio,
  Pressable,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  chapterGridColumns,
  chapterNumbers,
  filterBooks,
  findBook,
  quickJumpTarget,
  type Testament,
} from './domain/passages.ts';
import { margin, radius, space } from './theme.ts';
import { Button, Icon, Pill, T, styles, useTheme } from './ui.tsx';

export function ScripturePicker({
  currentBook,
  currentChapter,
  onSelect,
  onDismiss,
}: {
  currentBook: string;
  currentChapter: number;
  onSelect: (book: string, chapter: number) => void;
  onDismiss: () => void;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const fontScale = PixelRatio.getFontScale();

  const [testament, setTestament] = useState<Testament>(() => findBook(currentBook)?.testament ?? 'NT');
  const [search, setSearch] = useState('');
  const [selectedBookName, setSelectedBookName] = useState<string | null>(null);

  const selectedBook = selectedBookName ? findBook(selectedBookName) : undefined;
  const isSearching = search.trim().length > 0;
  const books = useMemo(() => filterBooks(search, testament), [search, testament]);
  const jump = useMemo(() => quickJumpTarget(search), [search]);

  const contentWidth = Math.max(240, width - margin * 2);
  const gap = space.sm;
  const columns = chapterGridColumns(contentWidth, fontScale);
  const tileWidth = Math.floor((contentWidth - gap * (columns - 1)) / columns);
  const tileMinHeight = Math.max(44, Math.ceil(40 * Math.min(fontScale, 2.5)));

  if (selectedBook) {
    const chapters = chapterNumbers(selectedBook);
    const isCurrentBook = selectedBook.name === currentBook;

    return (
      <View style={{ flex: 1, backgroundColor: palette.paper, paddingHorizontal: margin, paddingTop: space.sm }}>
        <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm, marginBottom: space.sm }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back to books"
            onPress={() => setSelectedBookName(null)}
            style={({ pressed }) => [
              styles.row,
              {
                minHeight: 44,
                paddingHorizontal: space.md,
                borderRadius: radius.pill,
                backgroundColor: palette.cardAlt,
                opacity: pressed ? 0.8 : 1,
                gap: space.xs,
              },
            ]}
          >
            <Icon name="chevron.left" size={16} color="ink" />
            <T variant="bodyStrong">Books</T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close picker"
            onPress={onDismiss}
            style={({ pressed }) => [
              styles.row,
              {
                minHeight: 44,
                paddingHorizontal: space.md,
                borderRadius: radius.pill,
                backgroundColor: palette.cardAlt,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <T variant="bodyStrong" color="lampText">Close</T>
          </Pressable>
        </View>

        <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md }]}>
          <View style={{ flexShrink: 1 }}>
            <T variant="heading">{selectedBook.name}</T>
            <T variant="caption" color="inkSoft">
              {selectedBook.chapters} {selectedBook.chapters === 1 ? 'chapter' : 'chapters'}
            </T>
          </View>
          {isCurrentBook ? <Pill label={`Current: ${currentChapter}`} tone="soft" /> : null}
        </View>

        <FlatList
          key={`grid-${columns}`}
          data={chapters}
          numColumns={columns}
          keyExtractor={(item) => String(item)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + space.xl, gap }}
          columnWrapperStyle={{ gap }}
          renderItem={({ item }) => {
            const isCurrent = isCurrentBook && item === currentChapter;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isCurrent
                    ? `${selectedBook.name}, chapter ${item}, current chapter`
                    : `${selectedBook.name}, chapter ${item}`
                }
                accessibilityState={{ selected: isCurrent }}
                onPress={() => onSelect(selectedBook.name, item)}
                style={({ pressed }) => ({
                  width: tileWidth,
                  minHeight: tileMinHeight,
                  paddingHorizontal: space.xs,
                  paddingVertical: space.xs,
                  borderRadius: radius.md,
                  backgroundColor: isCurrent ? palette.lamp : palette.card,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: isCurrent ? palette.lamp : palette.divider,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <T variant="bodyStrong" color={isCurrent ? 'onLamp' : 'ink'} style={{ fontVariant: ['tabular-nums'] }}>
                  {item}
                </T>
              </Pressable>
            );
          }}
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper, paddingHorizontal: margin, paddingTop: space.sm }}>
      <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm, marginBottom: space.sm }]}>
        <View style={[styles.row, { gap: space.sm, flexWrap: 'wrap', flexShrink: 1 }]}>
          <T variant="heading">Books</T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Return to ${currentBook} ${currentChapter}`}
            onPress={() => onSelect(currentBook, currentChapter)}
            style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}
          >
            <Pill label={`${currentBook} ${currentChapter}`} tone="soft" />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close picker"
          onPress={onDismiss}
          style={({ pressed }) => [
            styles.row,
            {
              minHeight: 44,
              paddingHorizontal: space.md,
              borderRadius: radius.pill,
              backgroundColor: palette.cardAlt,
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <T variant="bodyStrong" color="lampText">Close</T>
        </Pressable>
      </View>

      <View
        style={[
          styles.row,
          {
            backgroundColor: palette.card,
            borderColor: palette.divider,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: radius.md,
            paddingHorizontal: space.md,
            minHeight: 44,
            marginBottom: space.sm,
          },
        ]}
      >
        <Icon name="magnifyingglass" size={16} color="inkFaint" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search books (e.g. Psalm 150)"
          placeholderTextColor={palette.inkFaint}
          accessibilityLabel="Search Bible books"
          autoCorrect={false}
          returnKeyType="search"
          style={{
            flex: 1,
            color: palette.ink,
            fontSize: 16,
            paddingVertical: space.sm,
            paddingHorizontal: space.sm,
          }}
        />
        {isSearching ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            hitSlop={8}
            onPress={() => setSearch('')}
            style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="xmark.circle.fill" size={18} color="inkFaint" />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.row, { gap: space.sm, marginBottom: space.sm }]}>
        {(['OT', 'NT'] as const).map((t) => {
          const active = !isSearching && testament === t;
          return (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityLabel={t === 'OT' ? 'Old Testament' : 'New Testament'}
              accessibilityState={{ selected: active }}
              onPress={() => {
                setTestament(t);
                setSearch('');
              }}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 44,
                paddingVertical: space.sm,
                paddingHorizontal: space.md,
                borderRadius: radius.pill,
                backgroundColor: active ? palette.lamp : palette.cardAlt,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <T variant="bodyStrong" color={active ? 'onLamp' : 'inkSoft'}>
                {t === 'OT' ? 'Old' : 'New'}
              </T>
            </Pressable>
          );
        })}
      </View>

      {jump ? (
        <Button
          label={`Open ${jump.book.name} ${jump.chapter}`}
          icon="arrow.right"
          onPress={() => onSelect(jump.book.name, jump.chapter)}
          style={{ marginBottom: space.sm }}
        />
      ) : null}

      <FlatList
        data={books}
        keyExtractor={(item) => item.name}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xl, gap: space.xs }}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', paddingVertical: space.xl, gap: space.sm }}>
            <T color="inkSoft">No matching books</T>
            <Button label="Clear search" kind="quiet" onPress={() => setSearch('')} />
          </View>
        }
        renderItem={({ item }) => {
          const isCurrent = item.name === currentBook;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.chapters} ${item.chapters === 1 ? 'chapter' : 'chapters'}${isCurrent ? ', current book' : ''}`}
              accessibilityState={{ selected: isCurrent }}
              onPress={() => {
                if (item.chapters === 1) onSelect(item.name, 1);
                else setSelectedBookName(item.name);
              }}
              style={({ pressed }) => [
                styles.row,
                {
                  minHeight: 48,
                  paddingHorizontal: space.md,
                  paddingVertical: space.sm,
                  borderRadius: radius.md,
                  backgroundColor: isCurrent ? palette.cardAlt : palette.card,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: isCurrent ? palette.lamp : palette.divider,
                  justifyContent: 'space-between',
                  gap: space.sm,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View style={[styles.row, { flex: 1, flexWrap: 'wrap', gap: space.sm }]}>
                <T variant="bodyStrong" style={{ flexShrink: 1 }}>{item.name}</T>
                {isCurrent ? <Pill label="Current" tone="lamp" /> : null}
              </View>
              <View style={[styles.row, { gap: space.xs }]}>
                <T variant="caption" color="inkSoft" style={{ fontVariant: ['tabular-nums'] }}>{item.chapters}</T>
                <Icon name="chevron.right" size={14} color="inkFaint" />
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
