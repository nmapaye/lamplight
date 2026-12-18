// People: your profile, your groups, and your friends at a glance.
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { EmptyGroupsCard, GroupCard, useAddGroupSheet } from '../../src/components.tsx';
import { FriendsStrip, PersonRow } from '../../src/Friends.tsx';
import { useReady } from '../../src/session.tsx';
import { sizes, space } from '../../src/theme.ts';
import { Button, Card, IconButton, Screen, SectionTitle, T, styles } from '../../src/ui.tsx';

export default function People() {
  const { me, friends, incoming, groups } = useReady();
  const addGroup = useAddGroupSheet();

  return (
    <Screen>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T variant="title" accessibilityRole="header">People</T>
        <IconButton icon="bell" label="Activity" onPress={() => router.push('/activity')} />
      </View>
      <Card style={{ paddingVertical: space.md }}>
        <PersonRow uid={me} onPress={() => router.push(`/person/${me}`)} />
      </Card>

      <SectionTitle action={<IconButton icon="plus" label="Join or create a group" onPress={addGroup.open} />}>Your groups</SectionTitle>
      {groups.length === 0 ? (
        <EmptyGroupsCard onPress={addGroup.open} />
      ) : (
        groups.map((g) => (
          <GroupCard key={g.id} group={g} />
        ))
      )}

      <SectionTitle
        badge={incoming.length > 0 ? <T variant="captionStrong" color="accent">{incoming.length} new</T> : undefined}
        action={
          <Pressable accessibilityRole="button" accessibilityLabel="See all friends" onPress={() => router.push('/friends')} hitSlop={8} style={({ pressed }) => [{ minHeight: sizes.touch, justifyContent: 'center' }, pressed && styles.pressed]}>
            <T variant="captionStrong" color="accent">See all</T>
          </Pressable>
        }
      >
        Friends
      </SectionTitle>
      {friends.length === 0 ? (
        <Button label="Add a friend" icon="person.badge.plus" kind="secondary" onPress={() => router.push('/add-friend')} />
      ) : (
        <FriendsStrip />
      )}
      {addGroup.sheet}
    </Screen>
  );
}
