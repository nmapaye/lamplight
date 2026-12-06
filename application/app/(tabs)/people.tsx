import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { router } from 'expo-router';
import { act, confirm } from '../../src/act.ts';
import { acceptFriend, removeFriend } from '../../src/backend/friends.ts';
import { StreakBadge } from '../../src/components.tsx';
import { inviteLink } from '../../src/domain/codes.ts';
import { liveStreak } from '../../src/domain/streaks.ts';
import { useReady } from '../../src/session.tsx';
import { space } from '../../src/theme.ts';
import { Avatar, Button, Card, Empty, Icon, Screen, SectionTitle, T, styles } from '../../src/ui.tsx';

function PersonRow({ uid, children, onPress }: { uid: string; children?: React.ReactNode; onPress?: () => void }) {
  const { nameOf, profiles, today } = useReady();
  const streak = liveStreak(profiles[uid]?.streak, today);
  const body = (
    <View style={[styles.row, { gap: space.md, paddingVertical: space.sm }]}>
      <Avatar uid={uid} name={nameOf(uid)} size={42} />
      <View style={{ flex: 1 }}>
        <T variant="bodyStrong" numberOfLines={1}>{nameOf(uid)}</T>
      </View>
      {children ?? <StreakBadge count={streak} />}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={nameOf(uid)} onPress={onPress}>
      {body}
    </Pressable>
  );
}

export default function People() {
  const { db, me, profile, friends, incoming, outgoing, nameOf } = useReady();
  const [busy, setBusy] = useState<string | null>(null);
  const sorted = [...friends].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));

  const shareCode = () => {
    if (!profile) return;
    Share.share({
      message: `Add me on Lamplight so we can read the Bible together. My friend code is ${profile.friendCode}: ${inviteLink('friend', profile.friendCode)}`,
    }).catch(() => undefined);
  };

  return (
    <Screen>
      <T variant="title">People</T>
      <Button label="Add a friend" icon="person.badge.plus" onPress={() => router.push('/add-friend')} style={{ marginTop: space.lg }} />

      {incoming.length > 0 ? (
        <>
          <SectionTitle>Friend requests</SectionTitle>
          <Card>
            {incoming.map((uid) => (
              <PersonRow key={uid} uid={uid}>
                <View style={[styles.row, { gap: space.sm }]}>
                  <Button
                    label="Accept"
                    busy={busy === uid}
                    onPress={() => act(() => acceptFriend(db, me, uid), (b) => setBusy(b ? uid : null))}
                    style={{ minHeight: 36, paddingHorizontal: space.lg }}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Decline ${nameOf(uid)}`}
                    hitSlop={8}
                    onPress={() => act(() => removeFriend(db, me, uid))}
                  >
                    <Icon name="xmark" size={18} color="inkSoft" />
                  </Pressable>
                </View>
              </PersonRow>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>{friends.length === 1 ? '1 friend' : `${friends.length} friends`}</SectionTitle>
      {sorted.length === 0 ? (
        <Empty
          title="Find your people"
          body="Send your friend code to someone, or enter theirs. Friends can add each other to groups and see each other’s check-ins."
        />
      ) : (
        <Card>
          {sorted.map((uid) => (
            <PersonRow key={uid} uid={uid} onPress={() => router.push(`/person/${uid}`)} />
          ))}
        </Card>
      )}

      {outgoing.length > 0 ? (
        <>
          <SectionTitle>Waiting for them to accept</SectionTitle>
          <Card>
            {outgoing.map((uid) => (
              <PersonRow key={uid} uid={uid}>
                <Button
                  label="Cancel"
                  kind="quiet"
                  onPress={() => confirm('Cancel request?', `This takes back your friend request to ${nameOf(uid)}.`, 'Cancel request', () => act(() => removeFriend(db, me, uid)))}
                />
              </PersonRow>
            ))}
          </Card>
        </>
      ) : null}

      {profile ? (
        <>
          <SectionTitle>Your friend code</SectionTitle>
          <Card style={{ alignItems: 'center' }}>
            <T variant="code" selectable>{profile.friendCode}</T>
            <Button label="Share your code" kind="secondary" icon="square.and.arrow.up" onPress={shareCode} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
