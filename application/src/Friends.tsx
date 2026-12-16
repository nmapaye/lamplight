// Friends on People and the Friends page: who's done today, as a compact row of faces or a full list.
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { friendsCheckInsOn } from './backend/checkins.ts';
import type { CheckIn } from './backend/types.ts';
import { formatPassages } from './domain/passages.ts';
import { resolvePeopleSearch } from './domain/peopleSearch.ts';
import { extendStreak, liveStreak } from './domain/streaks.ts';
import { useReady } from './session.tsx';
import { StatusAvatar, Streak } from './progress.tsx';
import { space } from './theme.ts';
import { Card, Chevron, T, styles } from './ui.tsx';

/** Friends whose day is looked up, one read each. Past this, they show without today's status. */
const FRIENDS_LOOKED_UP = 50;

/** Keep a query only while the person can see and clear the search field. */
export function usePeopleSearch(...lists: (readonly string[])[]) {
  const [input, setQuery] = useState('');
  const search = resolvePeopleSearch(input, ...lists);
  if (input !== search.query) setQuery(search.query);
  return { ...search, setQuery };
}

/** A person with their face, name and leaf streak, or whatever `children` puts on the right. */
export function PersonRow({ uid, subtitle, children, onPress }: { uid: string; subtitle?: string; children?: React.ReactNode; onPress?: () => void }) {
  const { me, profile, nameOf, photoOf, profiles, today, doneToday } = useReady();
  const streak = liveStreak(uid === me ? profile?.streak : profiles[uid]?.streak, today);
  const body = (
    <View style={[styles.row, { gap: space.md, paddingVertical: space.xs }]}>
      <StatusAvatar name={nameOf(uid)} size={42} photo={photoOf(uid)} done={doneToday(uid)} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="bodyStrong" numberOfLines={1}>{nameOf(uid)}</T>
        {subtitle ? <T variant="caption" color="textSecondary">{subtitle}</T> : <Streak count={streak} size="sm" />}
      </View>
      {children ?? (onPress ? <Chevron /> : null)}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={nameOf(uid)} onPress={onPress}>
      {body}
    </Pressable>
  );
}

/**
 * Your friends with today's check-in for each, those who read first, then by name. Refreshes when
 * the screen comes into view.
 */
function useFriendsToday() {
  const { db, today, friends, nameOf } = useReady();
  const [read, setRead] = useState<Record<string, CheckIn | null>>({});
  const byName = useMemo(() => [...friends].sort((a, b) => nameOf(a).localeCompare(nameOf(b))), [friends, nameOf]);
  const key = byName.slice(0, FRIENDS_LOOKED_UP).join(',');

  const load = useCallback(async () => {
    if (key) setRead(await friendsCheckInsOn(db, key.split(','), today));
  }, [db, key, today]);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => undefined);
    }, [load]),
  );

  const ordered = [...byName.filter((u) => read[u]), ...byName.filter((u) => !read[u])];
  return { ordered, read };
}

/** One row of small faces, gold rings first for friends who are done today. Tapping one opens them. */
export function FriendsStrip() {
  const { nameOf, photoOf } = useReady();
  const { ordered, read } = useFriendsToday();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: space.xs }}>
      {ordered.map((uid) => (
        <Pressable key={uid} accessibilityRole="button" accessibilityLabel={nameOf(uid)} onPress={() => router.push(`/person/${uid}`)}>
          <StatusAvatar name={nameOf(uid)} size={36} photo={photoOf(uid)} done={!!read[uid]} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Friends with what they read today and their streak, narrowed to `only` when searching. */
export function FriendsList({ only }: { only?: readonly string[] }) {
  const { today, profiles, nameOf, photoOf } = useReady();
  const { ordered, read } = useFriendsToday();
  return (
    <Card>
      {(only ?? ordered).map((uid) => {
        const checkIn = read[uid];
        const looked = uid in read;
        const streak = checkIn ? extendStreak(profiles[uid]?.streak, today).count : liveStreak(profiles[uid]?.streak, today);
        return (
          <Pressable
            key={uid}
            accessibilityRole="button"
            accessibilityLabel={`${nameOf(uid)}${looked ? (checkIn ? ', read today' : ', not yet today') : ''}`}
            onPress={() => router.push(`/person/${uid}`)}
            style={[styles.row, { gap: space.md, paddingVertical: space.sm }]}
          >
            <StatusAvatar name={nameOf(uid)} size={40} photo={photoOf(uid)} done={!!checkIn} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>{nameOf(uid)}</T>
              {looked ? (
                <T variant="caption" color="textSecondary" numberOfLines={1}>
                  {checkIn ? (checkIn.passages.length ? formatPassages(checkIn.passages) : 'Done today') : 'Not yet today'}
                </T>
              ) : null}
            </View>
            <Streak count={streak} size="sm" />
          </Pressable>
        );
      })}
    </Card>
  );
}
