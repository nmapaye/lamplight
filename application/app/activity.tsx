import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { recentFriendCheckIns, recentGroupCheckIns } from '../src/backend/checkins.ts';
import type { CheckIn } from '../src/backend/types.ts';
import { CheckInPhotos } from '../src/CheckInPhotos.tsx';
import { CheckInCard } from '../src/components.tsx';
import {
  ALL_GROUPS_FILTER,
  filterActivityEntries,
  resolveActivityGroupFilter,
  toggleActivityGroupFilter,
  type ActivityEntry,
  type ActivityGroupFilter,
} from '../src/domain/activityFeed.ts';
import { relativeDay } from '../src/domain/dates.ts';
import { namesSentence } from '../src/domain/groups.ts';
import { formatPassages } from '../src/domain/passages.ts';
import { useSafety } from '../src/safety.tsx';
import { useReady } from '../src/session.tsx';
import { palette, radius, sizes, space } from '../src/theme.ts';
import { Avatar, Button, Card, Chip, Empty, IconButton, Screen, T, styles } from '../src/ui.tsx';

type Item = ActivityEntry<CheckIn>;

const at = (c: CheckIn) => c.createdAt?.toMillis() ?? Date.parse(`${c.day}T12:00:00`);

export default function Activity() {
  const { db, me, groups, friends, today, todayCheckIn, nudges, blocked, nameOf, photoOf, incoming } = useReady();
  const safety = useSafety();
  const [loaded, setItems] = useState<Item[] | null>(null);
  // People you blocked are left out as you block them, without reloading.
  const [picked, setPicked] = useState<ActivityGroupFilter>(ALL_GROUPS_FILTER);
  const filter = resolveActivityGroupFilter(picked, groups);
  // Forget an unavailable choice so it stays cleared if the groups change again.
  if (filter !== picked) setPicked(filter);
  const items = useMemo(
    () => (loaded ? filterActivityEntries(loaded.filter((item) => !blocked.has(item.checkIn.uid)), filter) : null),
    [loaded, blocked, filter],
  );
  const pickedGroup = groups.find((g) => g.id === filter);
  const [refreshing, setRefreshing] = useState(false);
  const groupKey = groups.map((g) => g.id).join(',');
  const friendKey = friends.join(',');
  const nudgedBy = [...new Set(nudges.filter((n) => n.day === today).map((n) => n.from))];

  const load = useCallback(async () => {
    const seen = new Set<string>();
    const out: Item[] = [];
    const lists = await Promise.all(groups.map((g) => recentGroupCheckIns(db, g.id, 25).catch(() => [] as CheckIn[])));
    lists.forEach((list, i) => {
      const g = groups[i];
      for (const c of list) {
        seen.add(`${c.uid}_${c.day}`);
        out.push({ kind: 'group', key: `${g.id}/${c.id}`, checkIn: c, groupId: g.id, groupName: g.name, sortAt: at(c) });
      }
    });
    // A friend's check-in already shown from a shared group is left out.
    const friendLists = await Promise.all(friends.map((f) => recentFriendCheckIns(db, f, 5).catch(() => [] as CheckIn[])));
    friendLists.flat().forEach((c) => {
      if (seen.has(`${c.uid}_${c.day}`)) return;
      out.push({ kind: 'friend', key: `f/${c.uid}/${c.id}`, checkIn: c, sortAt: at(c) });
    });
    setItems(out);
    // groupKey and friendKey stand for groups and friends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, groupKey, friendKey]);

  useFocusEffect(
    useCallback(() => {
      load().catch(() => setItems((prev) => prev ?? []));
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load().catch(() => undefined);
    setRefreshing(false);
  };

  return (
    <Screen padTop={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} />}>
      {safety.sheet}
      <T color="textSecondary" style={{ marginTop: space.xs }}>Quiet times from your groups and friends.</T>
      {groups.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space.md }} contentContainerStyle={{ gap: space.sm }}>
          {[{ id: ALL_GROUPS_FILTER as string, name: 'All' }, ...groups].map((g) => {
            const on = g.id === filter;
            return (
              <Pressable
                key={g.id}
                accessibilityRole="button"
                accessibilityLabel={g.id === ALL_GROUPS_FILTER ? 'Show all activity' : `Show only ${g.name}`}
                accessibilityState={{ selected: on }}
                onPress={() => setPicked(toggleActivityGroupFilter(filter, g.id))}
                style={{ minHeight: sizes.touch, maxWidth: 200, justifyContent: 'center', borderRadius: radius.round, paddingHorizontal: space.lg, backgroundColor: on ? palette.accent : palette.track }}
              >
                <T variant="captionStrong" color={on ? 'onAccent' : 'textPrimary'} numberOfLines={1}>{g.name}</T>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {nudgedBy.length > 0 && !todayCheckIn ? (
        <Card onPress={() => router.push('/check-in')}>
          <T variant="bodyStrong">{namesSentence(nudgedBy.map(nameOf))} nudged you to read today</T>
          <T variant="caption" color="accent" style={{ marginTop: space.xs }}>Open today’s quiet time</T>
        </Card>
      ) : null}

      {incoming.length > 0 ? (
        <Card onPress={() => router.push('/friends')}>
          <T variant="bodyStrong">
            {incoming.length === 1 ? `${nameOf(incoming[0])} wants to be friends` : `${incoming.length} friend requests`}
          </T>
          <T variant="caption" color="accent" style={{ marginTop: space.xs }}>Open Friends to answer</T>
        </Card>
      ) : null}

      {items && items.length === 0 && pickedGroup ? (
        <Empty title={`No recent check-ins in ${pickedGroup.name}`}>
          <Button label="Show all activity" kind="secondary" onPress={() => setPicked(ALL_GROUPS_FILTER)} />
        </Empty>
      ) : items && items.length === 0 ? (
        <Empty title="Quiet so far" body="When your friends and groups check in, their reading shows up here.">
          <Button label="Add a friend" kind="secondary" onPress={() => router.push('/add-friend')} />
        </Empty>
      ) : null}

      {(items ?? []).map((item) =>
        item.kind === 'group' ? (
          <CheckInCard
            key={item.key}
            db={db}
            checkIn={item.checkIn}
            groupId={item.groupId}
            groupName={item.groupName}
            me={me}
            today={today}
            nameOf={nameOf}
          />
        ) : (
          <Card key={item.key} onPress={() => router.push(`/person/${item.checkIn.uid}`)}>
            <View style={[styles.row, { gap: space.md }]}>
              <Avatar name={nameOf(item.checkIn.uid)} size={40} photo={photoOf(item.checkIn.uid)} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{nameOf(item.checkIn.uid)}</T>
                <T variant="caption" color="textSecondary">{relativeDay(item.checkIn.day, today)} · Friend</T>
              </View>
              <IconButton
                icon="ellipsis"
                label="Report or block"
                color="textSecondary"
                onPress={() =>
                  safety.menu({
                    kind: 'checkin',
                    about: item.checkIn.uid,
                    path: `users/${item.checkIn.uid}/checkins/${item.checkIn.id}`,
                    text: item.checkIn.note,
                  })
                }
              />
            </View>
            <CheckInPhotos checkIn={item.checkIn} style={{ marginTop: space.md }} />
            {item.checkIn.passages.length ? <View style={[styles.row, { marginTop: space.md }]}><Chip label={formatPassages(item.checkIn.passages)} /></View> : null}
            {item.checkIn.note ? <T style={{ marginTop: space.md }}>{item.checkIn.note}</T> : null}
          </Card>
        ),
      )}
    </Screen>
  );
}
