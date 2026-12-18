// Main: the sprout, this week, your pinned groups, The Method and your QT calendar. The book at the
// top opens the Bible, and your picture opens the profile menu.
import { useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { act } from '../../src/act.ts';
import type { MyGroup } from '../../src/backend/groups.ts';
import { setPinnedGroups } from '../../src/backend/settings.ts';
import { EmptyGroupsCard, GroupCard, useAddGroupSheet, useOpenReading } from '../../src/components.tsx';
import { weekOf } from '../../src/domain/dates.ts';
import { shownGroupIds, togglePin } from '../../src/domain/groups.ts';
import { myDayMissed } from '../../src/domain/completion.ts';
import { nextPassage, type Passage } from '../../src/domain/passages.ts';
import { planStatus } from '../../src/domain/plans.ts';
import { liveStreak } from '../../src/domain/streaks.ts';
import { MethodCard } from '../../src/Method.tsx';
import { ProfileMenu } from '../../src/ProfileMenu.tsx';
import { StatusAvatar, Streak, WeekCircles } from '../../src/progress.tsx';
import { QtCalendar, useMyFirstDay } from '../../src/QtCalendar.tsx';
import { useReady } from '../../src/session.tsx';
import { PopOut, useAfterClose } from '../../src/sheets.tsx';
import { SproutHero } from '../../src/Sprout.tsx';
import { hero, margin, sizes, space } from '../../src/theme.ts';
import { Glass, Icon, IconButton, PageBackground, Screen, SectionTitle, T, styles } from '../../src/ui.tsx';

/** Groups by how recently anyone in them was done, latest first. */
function byActivity(groups: readonly MyGroup[], groupDays: Record<string, Record<string, string[]>>): MyGroup[] {
  const latest = (g: MyGroup) => Object.keys(groupDays[g.id] ?? {}).filter((d) => (groupDays[g.id][d] ?? []).length > 0).sort().pop() ?? '';
  return [...groups].sort((a, b) => latest(b).localeCompare(latest(a)));
}

/** Every group, pinned first, each with a pin. Tapping one opens it. */
function AllGroups({ open, onClose, groups, shown }: { open: boolean; onClose: () => void; groups: MyGroup[]; shown: string[] }) {
  const { db, me } = useReady();
  const [full, setFull] = useState(false);
  const { after, onDismiss } = useAfterClose();
  const pinned = new Set(shown);
  const ordered = [...groups.filter((g) => pinned.has(g.id)), ...groups.filter((g) => !pinned.has(g.id))];
  const pin = (id: string) => {
    const next = togglePin(shown, id);
    setFull(next === 'full');
    if (next !== 'full') act(() => setPinnedGroups(db, me, next));
  };
  return (
    <PopOut
      openKey={open || null}
      onDismiss={onDismiss}
      onClose={() => {
        setFull(false);
        onClose();
      }}
      title="All groups"
      // About six rows, then it scrolls.
      maxHeight={6 * 76 + 70}
      footer={full ? <T color="textSecondary" align="center" style={{ paddingBottom: space.lg }}>Unpin a group first</T> : null}
    >
      {ordered.map((g) => {
        const on = pinned.has(g.id);
        return (
          <GroupCard
            key={g.id}
            group={g}
            onPress={() => {
              after(() => router.push(`/group/${g.id}`));
              onClose();
            }}
            trailing={<IconButton icon={on ? 'pin.fill' : 'pin'} label={on ? `Unpin ${g.name}` : `Pin ${g.name}`} color={on ? 'accent' : 'iconInactive'} onPress={() => pin(g.id)} />}
          />
        );
      })}
    </PopOut>
  );
}

/** The streak pill and the book at the top, and the bar's height below the status bar until it's measured. */
const TOP_ICON = 36;
const TOP_BAR = 58;

export default function Main() {
  const { db, me, profile, today, todayCheckIn, myCheckIns, checkInsReady, myStats, groups, groupDays, pinnedGroups, photoOf } = useReady();
  const firstDay = useMyFirstDay();
  const insets = useSafeAreaInsets();
  const openReading = useOpenReading();
  const addGroup = useAddGroupSheet();
  const [allOpen, setAllOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // The sprout fades as the page scrolls over it.
  const [scrollY] = useState(() => new Animated.Value(0));
  const [barHeight, setBarHeight] = useState(insets.top + TOP_BAR);

  const streak = liveStreak(profile?.streak, today);
  const week = weekOf(today);
  const myDays = new Map(myCheckIns.map((c) => [c.day, c] as const));

  const ordered = byActivity(groups, groupDays);
  const shown = shownGroupIds(ordered.map((g) => g.id), pinnedGroups);
  const pinned = shown.map((id) => ordered.find((g) => g.id === id)).filter((g): g is MyGroup => !!g);

  // The Bible opens at a group's plan reading first, else the chapter after your last QT.
  const planned = groups
    .map((g) => ({ group: g, status: g.plan ? planStatus(g.plan, today) : null }))
    .filter((p): p is { group: MyGroup; status: Extract<NonNullable<typeof p.status>, { kind: 'active' }> } => p.status?.kind === 'active');
  const lastPassages = myCheckIns.find((c) => c.passages.length)?.passages ?? [];
  const upNext: Passage = planned[0]?.status.reading[0]
    ?? (lastPassages.length ? nextPassage(lastPassages[lastPassages.length - 1]) : { book: 'John', from: 1, to: 1 });

  return (
    <View style={{ flex: 1 }}>
      <PageBackground />
      <View style={{ position: 'absolute', top: barHeight, left: 0, right: 0 }}><SproutHero scrollY={scrollY} /></View>
      {/* The top bar stays put; the page scrolls under it. */}
      <View
        onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
        style={[styles.row, { justifyContent: 'space-between', paddingTop: insets.top + space.sm, paddingBottom: space.sm, paddingHorizontal: margin, zIndex: 1 }]}
      >
        <T variant="wordmark" accessibilityRole="header">Wellspring</T>
        <View style={[styles.row, { gap: space.sm }]}>
          <Glass height={TOP_ICON} style={{ paddingHorizontal: space.md }}>
            <Streak count={streak} personalBest={streak > 0 && myStats != null && streak >= myStats.longestStreak} />
          </Glass>
          <IconButton icon="book" label="Read the Bible" filled size={TOP_ICON} onPress={() => openReading(upNext)} />
          <Pressable accessibilityRole="button" accessibilityLabel="Your profile menu" onPress={() => setMenuOpen(true)} hitSlop={6}>
            <StatusAvatar name={profile?.name ?? ''} photo={photoOf(me)} done={todayCheckIn !== null} size={34} />
          </Pressable>
        </View>
      </View>

      <Screen scrollY={scrollY} background={false} padTop={false} contentInsetAdjustmentBehavior="never" contentStyle={{ paddingTop: hero.height }}>
        <SectionTitle>This week</SectionTitle>
        <WeekCircles
          id="week:me"
          ready={checkInsReady}
          days={week}
          today={today}
          shareOf={(d) => (myDays.has(d) ? 1 : 0)}
          missedOf={(d) => checkInsReady && myDayMissed(d, today, myDays.has(d), firstDay)}
          photoOf={(d) => { const c = myDays.get(d); return c ? { db, checkIn: c } : null; }}
          onPick={(d) => d === today && router.push('/check-in')}
        />

        <SectionTitle
          action={
            groups.length > 0 ? (
              <Pressable accessibilityRole="button" accessibilityLabel="All groups" onPress={() => setAllOpen(true)} hitSlop={8} style={({ pressed }) => [styles.row, { gap: space.xs, minHeight: sizes.touch }, pressed && styles.pressed]}>
                <T variant="captionStrong" color="accent">All groups</T>
                <Icon name="chevron.right" size={12} color="sky" />
              </Pressable>
            ) : undefined
          }
        >
          Groups
        </SectionTitle>
        {pinned.length === 0 ? (
          <EmptyGroupsCard onPress={addGroup.open} />
        ) : (
          pinned.map((g) => (
            <GroupCard key={g.id} group={g} />
          ))
        )}

        <MethodCard />

        <QtCalendar style={{ marginTop: space.lg }} />
      </Screen>

      <ProfileMenu open={menuOpen} onClose={() => setMenuOpen(false)} top={barHeight} />
      <AllGroups open={allOpen} onClose={() => setAllOpen(false)} groups={ordered} shown={shown} />
      {addGroup.sheet}
    </View>
  );
}
