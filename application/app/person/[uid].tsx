import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../../src/act.ts';
import { recentFriendCheckIns } from '../../src/backend/checkins.ts';
import { acceptFriend, removeFriend, requestFriend } from '../../src/backend/friends.ts';
import { addMembers } from '../../src/backend/groups.ts';
import type { CheckIn } from '../../src/backend/types.ts';
import { StreakBadge } from '../../src/components.tsx';
import { relativeDay } from '../../src/domain/dates.ts';
import { MAX_GROUP_SIZE } from '../../src/domain/groups.ts';
import { formatPassage } from '../../src/domain/passages.ts';
import { liveStreak } from '../../src/domain/streaks.ts';
import { useReady } from '../../src/session.tsx';
import { space } from '../../src/theme.ts';
import { Avatar, Button, Card, PhotoGrid, Screen, SectionTitle, T, styles } from '../../src/ui.tsx';

export default function Person() {
  const { uid } = useLocalSearchParams<{ uid: string }>();
  const { db, me, friends, incoming, outgoing, groups, profiles, today, nameOf, loadProfiles } = useReady();
  const [recent, setRecent] = useState<CheckIn[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const isFriend = friends.includes(uid);
  const name = nameOf(uid);

  useEffect(() => {
    loadProfiles([uid]);
  }, [uid, loadProfiles]);

  useEffect(() => {
    if (!isFriend) return;
    recentFriendCheckIns(db, uid, 7).then(setRecent).catch(() => setRecent([]));
  }, [db, uid, isFriend]);

  const busyFor = (key: string) => (b: boolean) => setBusy(b ? key : null);
  const shared = groups.filter((g) => g.memberIds.includes(uid));
  const addable = groups.filter((g) => !g.memberIds.includes(uid));

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ alignItems: 'center' }}>
        <Avatar uid={uid} name={name} size={84} />
        <T variant="title" align="center" style={{ marginTop: space.md }}>{name}</T>
        <View style={{ marginTop: space.sm }}>
          <StreakBadge count={liveStreak(profiles[uid]?.streak, today)} />
        </View>
      </View>

      {!isFriend ? (
        <Card>
          {incoming.includes(uid) ? (
            <Button label={`Accept ${name.split(/\s+/)[0]}’s request`} busy={busy === 'f'} onPress={() => act(() => acceptFriend(db, me, uid), busyFor('f'))} />
          ) : outgoing.includes(uid) ? (
            <T color="inkSoft" align="center">Friend request sent. It’s waiting for them to accept.</T>
          ) : (
            <Button label="Add friend" icon="person.badge.plus" busy={busy === 'f'} onPress={() => act(() => requestFriend(db, me, uid), busyFor('f'))} />
          )}
        </Card>
      ) : null}

      {isFriend ? (
        <>
          <SectionTitle>Add to a group</SectionTitle>
          {addable.length === 0 ? (
            <Card>
              <T color="inkSoft">{groups.length === 0 ? 'Start a group to read together.' : `${name.split(/\s+/)[0]} is in all your groups.`}</T>
              {groups.length === 0 ? <Button label="Start a group" kind="secondary" onPress={() => router.push('/new-group')} style={{ marginTop: space.md }} /> : null}
            </Card>
          ) : (
            <Card>
              {addable.map((g) => {
                const full = g.memberIds.length >= MAX_GROUP_SIZE;
                return (
                  <View key={g.id} style={[styles.row, { paddingVertical: space.sm, gap: space.md }]}>
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong" numberOfLines={1}>{g.name}</T>
                      <T variant="caption" color="inkSoft">{g.memberIds.length} of {MAX_GROUP_SIZE}</T>
                    </View>
                    <Button
                      label={full ? 'Full' : 'Add'}
                      disabled={full}
                      busy={busy === g.id}
                      onPress={() => act(() => addMembers(db, me, g.id, [uid]), busyFor(g.id))}
                      style={{ minHeight: 36, paddingHorizontal: space.lg }}
                    />
                  </View>
                );
              })}
            </Card>
          )}
        </>
      ) : null}

      {shared.length > 0 ? (
        <>
          <SectionTitle>Groups together</SectionTitle>
          <Card>
            {shared.map((g) => (
              <T key={g.id} variant="bodyStrong" color="lampText" style={{ paddingVertical: space.xs }} onPress={() => router.push(`/group/${g.id}`)}>
                {g.name}
              </T>
            ))}
          </Card>
        </>
      ) : null}

      {isFriend ? (
        <>
          <SectionTitle>Recent reading</SectionTitle>
          <Card>
            {recent.length === 0 ? (
              <T color="inkSoft">Their check-ins show here.</T>
            ) : (
              recent.map((c) => (
                <View key={c.id} style={{ paddingVertical: space.xs, gap: space.xs }}>
                  <View style={[styles.row, { justifyContent: 'space-between' }]}>
                    <T color="inkSoft">{relativeDay(c.day, today)}</T>
                    <T variant="bodyStrong">{c.passage ? formatPassage(c.passage) : 'Checked in'}</T>
                  </View>
                  {c.photos.length > 0 ? <PhotoGrid photos={c.photos} compact /> : null}
                </View>
              ))
            )}
          </Card>
          <Button
            label="Remove friend"
            kind="danger"
            onPress={() =>
              confirm(`Remove ${name}?`, 'You stay in any groups you share. You can add each other again with your friend codes.', 'Remove', () =>
                act(async () => {
                  await removeFriend(db, me, uid);
                  router.back();
                }),
              )
            }
            style={{ marginTop: space.xl }}
          />
        </>
      ) : null}
    </Screen>
  );
}
