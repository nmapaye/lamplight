import { useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { router } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { acceptFriend, removeFriend } from '../src/backend/friends.ts';
import { filterPeopleByName, normalizeSearchText } from '../src/domain/peopleSearch.ts';
import { FriendsList, PersonRow } from '../src/Friends.tsx';
import { friendInviteMessage } from '../src/links.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Card, Empty, Icon, Screen, SearchField, SectionTitle, T, styles } from '../src/ui.tsx';

/** All your friends, requests both ways, and your friend code. Opened from People. */
export default function Friends() {
  const { db, me, profile, friends, incoming, outgoing, nameOf } = useReady();
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const searching = normalizeSearchText(query).length > 0;
  const shown = useMemo(
    () => ({
      friends: filterPeopleByName(friends, nameOf, query),
      incoming: filterPeopleByName(incoming, nameOf, query),
      outgoing: filterPeopleByName(outgoing, nameOf, query),
    }),
    [friends, incoming, outgoing, nameOf, query],
  );
  const hasPeople = friends.length + incoming.length + outgoing.length > 0;
  const noMatches = searching && shown.friends.length + shown.incoming.length + shown.outgoing.length === 0;

  const shareCode = () => {
    if (!profile) return;
    Share.share({ message: friendInviteMessage(profile.friendCode) }).catch(() => undefined);
  };

  return (
    <Screen padTop={false}>
      <Button label="Add a friend" icon="person.badge.plus" onPress={() => router.push('/add-friend')} />
      {hasPeople ? <SearchField value={query} onChange={setQuery} placeholder="Search by name" label="Search friends by name" /> : null}
      {noMatches ? <Empty title="No matching people" body={`No one matches “${query.trim()}”.`} /> : null}

      {shown.incoming.length > 0 ? (
        <>
          <SectionTitle>Friend requests</SectionTitle>
          <Card>
            {shown.incoming.map((uid) => (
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
                    <Icon name="xmark" size={18} color="textSecondary" />
                  </Pressable>
                </View>
              </PersonRow>
            ))}
          </Card>
        </>
      ) : null}

      {!searching || shown.friends.length > 0 ? (
        <SectionTitle>{shown.friends.length === 1 ? '1 friend' : `${shown.friends.length} friends`}</SectionTitle>
      ) : null}
      {friends.length === 0 ? (
        <Empty
          title="Find your people"
          body="Send your friend code to someone, or enter theirs. Friends can add each other to groups and see each other’s quiet times."
        />
      ) : shown.friends.length > 0 ? (
        <FriendsList only={searching ? shown.friends : undefined} />
      ) : null}

      {shown.outgoing.length > 0 ? (
        <>
          <SectionTitle>Waiting for them to accept</SectionTitle>
          <Card>
            {shown.outgoing.map((uid) => (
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
          <SectionTitle>{profile.username ? 'Your username and friend code' : 'Your friend code'}</SectionTitle>
          <Card style={{ alignItems: 'center' }}>
            {profile.username ? <T variant="heading" selectable>@{profile.username}</T> : null}
            <T variant="code" selectable>{profile.friendCode}</T>
            <Button label="Share your code" kind="secondary" icon="square.and.arrow.up" onPress={shareCode} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
