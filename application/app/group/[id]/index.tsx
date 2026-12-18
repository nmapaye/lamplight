// A group: its week, members, calendar and history. Stats, notes, chat, prayers and settings open
// from the top.
import { useCallback, useEffect, useState } from 'react';
import { Animated, Pressable, ScrollView, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import type { DocumentSnapshot } from 'firebase/firestore';
import { act } from '../../../src/act.ts';
import { groupCheckInsPage, shareCheckInWithGroup, watchGroupFeed } from '../../../src/backend/checkins.ts';
import { membersPage, watchRequests } from '../../../src/backend/groups.ts';
import type { CheckIn, JoinRequest, Member } from '../../../src/backend/types.ts';
import { CheckInCard } from '../../../src/components.tsx';
import { DaySheet, type PickedDay } from '../../../src/DaySheet.tsx';
import { GroupCalendar, GroupWeek } from '../../../src/GroupDays.tsx';
import { groupDayCompletion, type GroupDayCompletion } from '../../../src/domain/completion.ts';
import { dayKey, weekOf } from '../../../src/domain/dates.ts';
import { canManage } from '../../../src/domain/groups.ts';
import { hasPlayed, recordPlayed } from '../../../src/domain/shown.ts';
import { GroupStats } from '../../../src/GroupStats.tsx';
import { timing, useInView, useReduceMotion } from '../../../src/motion.ts';
import { GroupAvatar, StatusAvatar, Streak } from '../../../src/progress.tsx';
import { useGroupToday, useReady } from '../../../src/session.tsx';
import { PopOut, useAfterClose } from '../../../src/sheets.tsx';
import { motion, palette, radius, sizes, space, typography } from '../../../src/theme.ts';
import { Button, Card, CardTitle, Icon, IconButton, Screen, SectionTitle, T, styles } from '../../../src/ui.tsx';

const PREVIEW = 11;

/** Sizes for the members row: a face with a first name under it. */
const FACE = 40;
const FACE_SLOT = 60;
/** How far to the left a member starts. */
const FACE_FROM = 46;

/**
 * One place in the members row. The first time the row shows after the app opens, members slide in
 * from the left one after another, then Add pops in; after that they're simply there.
 */
function SlideIn({ play, index, pop, children }: { play: boolean; index: number; pop?: boolean; children: React.ReactNode }) {
  const [shown] = useState(() => new Animated.Value(play ? 0 : 1));
  useEffect(() => {
    if (!play) return;
    timing(shown, 1, pop ? motion.memberAdd : motion.member, { delay: index * motion.memberStagger + (pop ? motion.member - motion.memberStagger : 0) }).start();
  }, [play, index, pop, shown]);
  const transform = pop ? [{ scale: shown }] : [{ translateX: shown.interpolate({ inputRange: [0, 1], outputRange: [-FACE_FROM, 0] }) }];
  return <Animated.View style={{ opacity: shown, transform }}>{children}</Animated.View>;
}

function AddMemberTile({ groupId }: { groupId: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Add member"
      onPress={() => router.push(`/group/${groupId}/add`)}
      style={({ pressed }) => [{ width: FACE_SLOT, alignItems: 'center' }, pressed && styles.pressed]}
    >
      <View
        style={{
          width: FACE + (sizes.ring + sizes.ringGap) * 2,
          height: FACE + (sizes.ring + sizes.ringGap) * 2,
          borderRadius: radius.round,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: palette.statusGray,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name="plus" size={18} color="accent" />
      </View>
      <T variant="caption" color="accent" style={{ marginTop: space.xs }}>Add</T>
    </Pressable>
  );
}

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, today, blocked, nameOf, photoOf, myCheckIns, loadProfiles, rememberNames, refreshCounts } = useReady();
  const { days, count, periods, streak } = useGroupToday(id ?? '');
  // Members who read today, counted from the day they joined, and whether that's everyone.
  const todays = groupDayCompletion(periods, days[today] ?? [], today, me, count);
  const readers = days[today] ?? [];
  const group = groups.find((g) => g.id === id);
  const [feed, setFeed] = useState<CheckIn[]>([]);
  const [older, setOlder] = useState<CheckIn[]>([]);
  const [cursor, setCursor] = useState<DocumentSnapshot | null>(null);
  const [more, setMore] = useState(true);
  const [preview, setPreview] = useState<Member[]>([]);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  // A day tapped in the week or the calendar, shown in a sheet of who was done.
  const [menuOpen, setMenuOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const { after, onDismiss } = useAfterClose();
  const [picked, setPicked] = useState<PickedDay | null>(null);
  const admin = group ? canManage({ me, ownerId: group.ownerId, role: group.myRole }) : false;

  useEffect(() => {
    if (!id) return;
    return watchGroupFeed(db, id, (items, last) => {
      setFeed(items);
      setCursor((c) => c ?? last);
      setMore(items.length >= 30);
    });
  }, [db, id]);

  useEffect(() => {
    if (!id || !admin) return;
    return watchRequests(db, id, setRequests, () => setRequests([]));
  }, [db, id, admin]);

  // Profile colors and photos for the members and posters shown here.
  const faces = [...new Set([...preview.map((m) => m.uid), ...feed.map((c) => c.uid), ...older.map((c) => c.uid)])].sort().join(',');
  useEffect(() => {
    if (faces) loadProfiles(faces.split(','));
  }, [faces, loadProfiles]);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      refreshCounts();
      membersPage(db, id, { size: PREVIEW })
        .then((page) => {
          setPreview(page.members);
          rememberNames(page.members);
        })
        .catch(() => undefined);
    }, [db, id, refreshCounts, rememberNames, setPreview]),
  );

  // Once the members are in and the page is in front, the row plays, unless it has before.
  const inView = useInView();
  const reduce = useReduceMotion();
  const rowId = `members:${id}`;
  const [row, setRow] = useState<'waiting' | 'play' | 'still'>(() => (hasPlayed(rowId) ? 'still' : 'waiting'));
  const rowReady = inView && preview.length > 0;
  if (row === 'waiting' && rowReady) setRow(reduce ? 'still' : 'play');
  useEffect(() => {
    if (row !== 'waiting') recordPlayed(rowId);
  }, [row, rowId]);

  if (!group) {
    return (
      <Screen padTop={false}>
        <Stack.Screen options={{ title: '' }} />
        <T variant="heading">You’ve left this group, or its owner closed it.</T>
        <Button label="Back to Main" kind="secondary" onPress={() => router.navigate('/')} style={{ marginTop: space.lg }} />
      </Screen>
    );
  }

  const loadOlder = () =>
    act(async () => {
      if (!cursor) return;
      const page = await groupCheckInsPage(db, group.id, cursor);
      setOlder((o) => [...o, ...page.items]);
      setCursor(page.last);
      setMore(page.items.length >= 30);
    }, (b) => setBusy(b ? 'more' : null));

  const total = count ?? Math.max(readers.length, 1);
  const week = weekOf(today);
  const firstDay = group.createdAt ? dayKey(group.createdAt.toDate()) : null;
  const myToday = myCheckIns.find((c) => c.day === today);
  const sharedHere = readers.includes(me);
  const items = [...feed, ...older.filter((o) => !feed.some((f) => f.id === o.id))].filter((c) => !blocked.has(c.uid));
  const pick = (day: string, progress: GroupDayCompletion) => setPicked({ day, progress });

  return (
    <Screen padTop={false}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={styles.row}>
              <IconButton icon="chart.line.uptrend.xyaxis" label="Group stats" onPress={() => setStatsOpen(true)} />
              <IconButton icon="note.text" label="Notes" onPress={() => router.push(`/group/${group.id}/notes`)} />
              <IconButton icon="ellipsis" label="More group options" onPress={() => setMenuOpen(true)} />
            </View>
          ),
        }}
      />

      <View style={[styles.row, { gap: space.md, marginTop: space.sm }]}>
        <GroupAvatar id={group.id} name={group.name} photo={group.photo} size={48} />
        <T variant="title" numberOfLines={2} style={{ flex: 1 }} accessibilityRole="header">{group.name}</T>
      </View>
      {group.description ? <T color="textSecondary" style={{ marginTop: space.sm }}>{group.description}</T> : null}

      <SectionTitle
        badge={<Streak count={streak} label="for the group" />}
        action={<IconButton icon="chart.bar" label="Goal and weekly recap" onPress={() => router.push(`/group/${group.id}/week`)} />}
      >
        This week
      </SectionTitle>
      <GroupWeek groupId={group.id} firstDay={firstDay} days={week} byDay={days} total={total} today={today} onPick={pick} />
      {myToday && !sharedHere ? (
        <Button
          label="Share today’s QT here"
          kind="quiet"
          busy={busy === 'share'}
          onPress={() => act(() => shareCheckInWithGroup(db, me, today, group.id), (b) => setBusy(b ? 'share' : null))}
          style={{ marginTop: space.sm }}
        />
      ) : null}

      <SectionTitle
        action={
          <Pressable accessibilityRole="button" accessibilityLabel="See all members" onPress={() => router.push(`/group/${group.id}/members`)} hitSlop={8} style={({ pressed }) => [{ minHeight: sizes.touch, justifyContent: 'center' }, pressed && styles.pressed]}>
            <T variant="captionStrong" color="accent">See all</T>
          </Pressable>
        }
      >
        {count === null ? 'Members' : `Members · ${count}`}
      </SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
        {row === 'waiting' ? <View style={{ height: FACE + 2 * (sizes.ring + sizes.ringGap) + space.xs + typography.caption.lineHeight }} /> : (
          <>
            {preview.map((m, i) => {
              const read = todays.readers.includes(m.uid);
              return (
                <SlideIn key={m.uid} play={row === 'play'} index={i}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={m.uid === me ? 'You' : m.name}
                    onPress={() => router.push(`/person/${m.uid}`)}
                    style={({ pressed }) => [{ width: FACE_SLOT, alignItems: 'center' }, pressed && styles.pressed]}
                  >
                    <StatusAvatar name={m.name} size={FACE} photo={photoOf(m.uid)} done={read} tone={todays.share === 1 ? 'gold' : read ? 'green' : 'gray'} />
                    <T variant="caption" numberOfLines={1} style={{ marginTop: space.xs, maxWidth: FACE_SLOT }}>
                      {m.uid === me ? 'You' : m.name.split(/\s+/)[0]}
                    </T>
                  </Pressable>
                </SlideIn>
              );
            })}
            <SlideIn key={`add-${row}`} play={row === 'play'} index={preview.length} pop><AddMemberTile groupId={group.id} /></SlideIn>
          </>
        )}
      </ScrollView>
      {admin && requests.length > 0 ? (
        <Card onPress={() => router.push(`/group/${group.id}/members`)}>
          <T variant="bodyStrong">{requests.length === 1 ? `${requests[0].name} asked to join` : `${requests.length} people asked to join`}</T>
          <T variant="caption" color="accent">Review requests</T>
        </Card>
      ) : null}

      <GroupCalendar groupId={group.id} firstDay={firstDay} total={total} style={{ marginTop: space.xl }} onPick={pick} />

      <Card style={{ marginTop: space.lg }}>
        <CardTitle
          action={
            <Pressable accessibilityRole="button" accessibilityLabel="All of the group's history" onPress={() => router.push({ pathname: '/history', params: { groupId: group.id } })} hitSlop={8} style={({ pressed }) => [{ minHeight: sizes.touch, justifyContent: 'center' }, pressed && styles.pressed]}>
              <T variant="captionStrong" color="accent">See all</T>
            </Pressable>
          }
        >
          Group history
        </CardTitle>
        {items.length === 0 ? (
          <T color="textSecondary">Quiet times show here as members log them.</T>
        ) : (
          items.map((c) => (
            <CheckInCard key={c.id} db={db} checkIn={c} groupId={group.id} me={me} today={today} nameOf={nameOf} photoOf={photoOf} flat />
          ))
        )}
        {more && items.length > 0 ? <Button label="Show older" kind="quiet" busy={busy === 'more'} onPress={loadOlder} /> : null}
      </Card>
      <PopOut openKey={menuOpen || null} title="Group options" onClose={() => setMenuOpen(false)} onDismiss={onDismiss}>
        {([
          ['Group chat', 'bubble.left.and.bubble.right', 'chat'],
          ['Prayer requests', 'hands.sparkles', 'prayers'],
          ['Group settings', 'gearshape', 'settings'],
        ] as const).map(([label, icon, route]) => (
          <Button
            key={route}
            label={label}
            icon={icon}
            kind="quiet"
            onPress={() => {
              after(() => router.push(`/group/${group.id}/${route}`));
              setMenuOpen(false);
            }}
          />
        ))}
      </PopOut>
      <GroupStats group={group} open={statsOpen} onClose={() => setStatsOpen(false)} />
      <DaySheet key={`${group.id}:${total}`} groupId={group.id} picked={picked} onClose={() => setPicked(null)} />
    </Screen>
  );
}
