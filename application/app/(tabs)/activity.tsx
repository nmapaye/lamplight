import { useCallback, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { recentFriendCheckIns, recentGroupCheckIns } from '../../src/backend/checkins.ts';
import type { CheckIn } from '../../src/backend/types.ts';
import { CheckInCard } from '../../src/components.tsx';
import { relativeDay } from '../../src/domain/dates.ts';
import { formatPassage } from '../../src/domain/passages.ts';
import { useReady } from '../../src/session.tsx';
import { space } from '../../src/theme.ts';
import { Avatar, Button, Card, Empty, PhotoGrid, Pill, Screen, T, styles, useTheme } from '../../src/ui.tsx';

type Item =
  | { kind: 'group'; key: string; checkIn: CheckIn; groupId: string; groupName: string; sortAt: number }
  | { kind: 'friend'; key: string; checkIn: CheckIn; sortAt: number };

const at = (c: CheckIn) => c.createdAt?.toMillis() ?? Date.parse(`${c.day}T12:00:00`);

export default function Activity() {
  const { db, me, groups, friends, today, nameOf, incoming } = useReady();
  const { palette } = useTheme();
  const [items, setItems] = useState<Item[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const groupKey = groups.map((g) => g.id).join(',');
  const friendKey = friends.join(',');

  const load = useCallback(async () => {
    const seen = new Set<string>();
    const out: Item[] = [];
    const lists = await Promise.all(groups.map((g) => recentGroupCheckIns(db, g.id, 25).catch(() => [] as CheckIn[])));
    lists.forEach((list, i) => {
      const g = groups[i];
      for (const c of list) {
        const who = `${c.uid}_${c.day}`;
        if (seen.has(who)) continue;
        seen.add(who);
        out.push({ kind: 'group', key: `${g.id}/${c.id}`, checkIn: c, groupId: g.id, groupName: g.name, sortAt: at(c) });
      }
    });
    const inGroups = new Set(groups.flatMap((g) => g.memberIds));
    const outside = friends.filter((f) => !inGroups.has(f));
    const friendLists = await Promise.all(outside.map((f) => recentFriendCheckIns(db, f, 5).catch(() => [] as CheckIn[])));
    friendLists.flat().forEach((c) => {
      out.push({ kind: 'friend', key: `f/${c.uid}/${c.id}`, checkIn: c, sortAt: at(c) });
    });
    out.sort((a, b) => b.sortAt - a.sortAt);
    setItems(out.slice(0, 80));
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
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.lamp} />}>
      <T variant="title">Activity</T>
      <T color="inkSoft" style={{ marginTop: space.xs }}>Check-ins from your groups and friends.</T>

      {incoming.length > 0 ? (
        <Card onPress={() => router.navigate('/people')}>
          <T variant="bodyStrong">
            {incoming.length === 1 ? `${nameOf(incoming[0])} wants to be friends` : `${incoming.length} friend requests`}
          </T>
          <T variant="caption" color="lampText" style={{ marginTop: space.xs }}>Open People to answer</T>
        </Card>
      ) : null}

      {items && items.length === 0 ? (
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
              <Avatar uid={item.checkIn.uid} name={nameOf(item.checkIn.uid)} size={40} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong">{nameOf(item.checkIn.uid)}</T>
                <T variant="caption" color="inkSoft">{relativeDay(item.checkIn.day, today)} · Friend</T>
              </View>
              {item.checkIn.passage ? <Pill label={formatPassage(item.checkIn.passage)} tone="soft" /> : null}
            </View>
            {item.checkIn.photos.length > 0 ? <View style={{ marginTop: space.sm }}><PhotoGrid photos={item.checkIn.photos} compact /></View> : null}
            {item.checkIn.note ? <T style={{ marginTop: space.sm }}>{item.checkIn.note}</T> : null}
          </Card>
        ),
      )}
    </Screen>
  );
}
