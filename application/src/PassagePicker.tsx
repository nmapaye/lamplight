// The sheet for choosing what you read at check-in: a book tile, then chapters, then verses if you like.
// Also the Passage card that opens it, used by Check in and Log quiet time.
import { useEffect, useState } from 'react';
import { Animated, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MyGroup } from './backend/groups.ts';
import { LIMITS, type CheckIn } from './backend/types.ts';
import type { DayKey } from './domain/dates.ts';
import {
  BOOKS,
  addPassage,
  formatPassage,
  makePassage,
  nextPassage,
  tapRange,
  verseCount,
  type Book,
  type NumberRange,
  type Passage,
} from './domain/passages.ts';
import { planStatus } from './domain/plans.ts';
import { timing, useReduceMotion } from './motion.ts';
import { margin, motion, palette, radius, space } from './theme.ts';
import { Button, Card, Icon, T, styles } from './ui.tsx';

const GAP = space.sm;

function Tile({ label, accessibilityLabel, width, selected, marked, onPress }: {
  label: string;
  accessibilityLabel: string;
  width: number;
  selected?: boolean;
  /** The suggested next book, outlined. */
  marked?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        width,
        height: 46,
        borderRadius: radius.control,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? palette.accent : palette.card,
        borderWidth: 2,
        borderColor: marked && !selected ? palette.accent : 'transparent',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <T variant="bodyStrong" color={selected ? 'onAccent' : 'textPrimary'} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </T>
    </Pressable>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>{children}</View>;
}

function NumberGrid({ count, label, width, range, onTap }: {
  count: number;
  label: (n: number) => string;
  width: number;
  range: NumberRange | null;
  onTap: (n: number) => void;
}) {
  return (
    <Grid>
      {Array.from({ length: count }, (_, i) => i + 1).map((n) => (
        <Tile
          key={n}
          label={String(n)}
          accessibilityLabel={label(n)}
          width={width}
          selected={!!range && range.from <= n && n <= range.to}
          onPress={() => onTap(n)}
        />
      ))}
    </Grid>
  );
}

/**
 * Opens on the book tiles. One-chapter books go straight to their verses; other books show
 * their chapters, and a single chapter can be narrowed to verses. In both grids one tap picks
 * one number and a second tap picks the numbers between.
 */
export function PassagePicker({ visible, suggested, onPick, onClose }: {
  visible: boolean;
  /** Outlined on the book tiles and picked when you open its book. */
  suggested: Passage | null;
  onPick: (passage: Passage) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [book, setBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<NumberRange | null>(null);
  /** Set while the verse grid shows; null there means no verse picked yet. */
  const [verses, setVerses] = useState<NumberRange | null | undefined>(undefined);
  const inner = width - margin * 2;
  const tile = (across: number) => (inner - GAP * (across - 1)) / across;
  const choosingVerses = verses !== undefined;
  const chapter = chapters?.from ?? 1;

  const reset = () => {
    setBook(null);
    setChapters(null);
    setVerses(undefined);
  };
  const close = () => {
    reset();
    onClose();
  };
  const add = (p: Passage | null) => {
    if (!p) return;
    reset();
    onPick(p);
  };
  const suggestedVerses = (b: string, c: number) =>
    suggested?.book === b && suggested.from === c && suggested.verses ? suggested.verses : null;

  const openBook = (b: Book) => {
    setBook(b);
    if (b.chapters === 1) {
      setChapters({ from: 1, to: 1 });
      setVerses(suggestedVerses(b.name, 1));
      return;
    }
    setChapters(suggested?.book === b.name ? { from: suggested.from, to: suggested.to } : null);
    setVerses(undefined);
  };
  const back = () => {
    if (choosingVerses && book && book.chapters > 1) setVerses(undefined);
    else reset();
  };

  const testament = (t: Book['testament'], title: string) => (
    <>
      <T variant="label" color="textSecondary" style={{ marginTop: space.lg, marginBottom: space.sm }}>{title}</T>
      <Grid>
        {BOOKS.filter((b) => b.testament === t).map((b) => (
          <Tile key={b.name} label={b.short} accessibilityLabel={b.name} width={tile(5)} marked={suggested?.book === b.name} onPress={() => openBook(b)} />
        ))}
      </Grid>
    </>
  );

  const title = !book ? 'Choose a book' : choosingVerses && book.chapters > 1 ? `${book.name} ${chapter}` : book.name;
  const backLabel = !book ? 'Cancel' : choosingVerses && book.chapters > 1 ? 'Chapters' : 'Books';
  const wholeChapters = book && chapters ? makePassage(book.name, chapters.from, chapters.to) : null;
  const someVerses = book && verses ? makePassage(book.name, chapter, chapter, verses) : null;

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  if (!book) {
    body = (
      <>
        {testament('OT', 'Old Testament')}
        {testament('NT', 'New Testament')}
      </>
    );
  } else if (choosingVerses) {
    body = (
      <>
        <T variant="caption" color="textSecondary" style={{ marginBottom: space.md }}>
          Tap a verse. Tap a second one to add the verses between.
        </T>
        <NumberGrid
          count={verseCount(book.name, chapter)}
          label={(n) => `${book.name} ${chapter}:${n}`}
          width={tile(7)}
          range={verses}
          onTap={(n) => setVerses((r) => tapRange(r ?? null, n))}
        />
      </>
    );
    footer = (
      <>
        <Button
          label={someVerses ? `Add ${formatPassage(someVerses)}` : 'Choose a verse'}
          icon={someVerses ? 'plus' : undefined}
          disabled={!someVerses}
          onPress={() => add(someVerses)}
        />
        <Button label={`Add all of ${formatPassage({ book: book.name, from: chapter, to: chapter })}`} kind="quiet" onPress={() => add(makePassage(book.name, chapter))} />
      </>
    );
  } else {
    const single = chapters && chapters.from === chapters.to;
    body = (
      <>
        <T variant="caption" color="textSecondary" style={{ marginBottom: space.md }}>
          Tap a chapter. Tap a second one to add the chapters between.
        </T>
        <NumberGrid
          count={book.chapters}
          label={(n) => `${book.name} ${n}`}
          width={tile(6)}
          range={chapters}
          onTap={(n) => setChapters((r) => tapRange(r, n))}
        />
      </>
    );
    footer = (
      <>
        <Button
          label={wholeChapters ? `Add ${formatPassage(wholeChapters)}` : 'Choose a chapter'}
          icon={wholeChapters ? 'plus' : undefined}
          disabled={!wholeChapters}
          onPress={() => add(wholeChapters)}
        />
        {single ? (
          <Button label="Choose verses" kind="secondary" onPress={() => setVerses(suggestedVerses(book.name, chapter))} style={{ marginTop: space.sm }} />
        ) : null}
      </>
    );
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: palette.background }}>
        <View style={[styles.row, { paddingHorizontal: margin, paddingVertical: space.lg }]}>
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={book ? back : close} style={[styles.row, { gap: 2 }]}>
              {book ? <Icon name="chevron.left" size={16} color="accent" /> : null}
              <T variant="bodyStrong" color="accent">{backLabel}</T>
            </Pressable>
          </View>
          <T variant="bodyStrong">{title}</T>
          <View style={{ flex: 1 }} />
        </View>

        <ScrollView contentContainerStyle={{ paddingHorizontal: margin, paddingBottom: space.xl }}>{body}</ScrollView>

        {footer ? (
          <View style={{ paddingHorizontal: margin, paddingTop: space.md, paddingBottom: insets.bottom + space.sm, borderTopWidth: 1, borderTopColor: palette.border }}>
            {footer}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/**
 * What to read on `day`: the reading of a group plan (`planGroup`'s, else the first group with
 * one), else the chapter after your last check-in, else John 1.
 */
export function suggestedReading(groups: readonly MyGroup[], myCheckIns: readonly CheckIn[], day: DayKey, planGroup?: string): Passage[] {
  const plan = groups.find((g) => g.id === planGroup)?.plan ?? groups.find((g) => g.plan)?.plan ?? null;
  const status = plan ? planStatus(plan, day) : null;
  if (status?.kind === 'active') return status.reading;
  const last = myCheckIns.find((c) => c.day < day && c.passages.length)?.passages ?? [];
  return last.length ? [nextPassage(last[last.length - 1])] : [{ book: 'John', from: 1, to: 1 }];
}

/**
 * The Passage card: the passages so far, each removable, and a button that opens the picker.
 * The picker outlines the chapter after the last passage, or `suggested` when there is none.
 */
export function PassageEditor({ passages, onChange, suggested, attention = 0 }: {
  passages: readonly Passage[];
  onChange: (passages: Passage[]) => void;
  suggested: Passage | null;
  /** Goes up each time Log is tapped without a passage, to point here. */
  attention?: number;
}) {
  const [picking, setPicking] = useState(false);
  const last = passages[passages.length - 1];
  const reduce = useReduceMotion();
  const [glow] = useState(() => new Animated.Value(0));
  const asking = attention > 0 && passages.length === 0;
  useEffect(() => {
    if (!asking) {
      glow.setValue(0);
      return;
    }
    if (reduce) {
      glow.setValue(1);
      return;
    }
    glow.setValue(0);
    timing(glow, 1, motion.fade).start();
  }, [asking, attention, reduce, glow]);
  return (
    <Card>
      <Animated.View
        pointerEvents="none"
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.card, borderWidth: 1.5, borderColor: palette.accent, backgroundColor: palette.skyTint, opacity: glow }}
      />
      <T variant="label">Passage</T>
      {passages.map((p, i) => (
        <View key={`${p.book}${p.from}${i}`} style={[styles.row, { justifyContent: 'space-between', paddingVertical: space.sm }]}>
          <T variant="heading" color="accent">{formatPassage(p)}</T>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${formatPassage(p)}`}
            hitSlop={10}
            onPress={() => onChange(passages.filter((_, j) => j !== i))}
          >
            <Icon name="xmark.circle.fill" size={22} color="iconInactive" />
          </Pressable>
        </View>
      ))}
      {passages.length < LIMITS.passages ? (
        <Button
          label={passages.length ? 'Add another passage' : 'Add a passage'}
          icon="plus"
          kind="quiet"
          onPress={() => setPicking(true)}
          style={{ marginTop: passages.length ? space.sm : space.xs, alignSelf: 'flex-start', paddingHorizontal: 0 }}
        />
      ) : null}
      {asking ? (
        <T variant="caption" color="todayText" accessibilityLiveRegion="polite" accessibilityRole="alert">Add a passage to log your quiet time.</T>
      ) : null}
      <PassagePicker
        visible={picking}
        suggested={last ? nextPassage(last) : suggested}
        onPick={(p) => {
          onChange(addPassage(passages, p, LIMITS.passages));
          setPicking(false);
        }}
        onClose={() => setPicking(false)}
      />
    </Card>
  );
}
