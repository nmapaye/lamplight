import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../../../src/act.ts';
import { deleteGroup, leaveGroup, newInviteCode, removeMember, renameGroup } from '../../../src/backend/groups.ts';
import { MAX_GROUP_NAME } from '../../../src/domain/groups.ts';
import { useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Avatar, Button, Card, Field, Screen, SectionTitle, T, styles } from '../../../src/ui.tsx';

export default function GroupSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, nameOf } = useReady();
  const group = groups.find((g) => g.id === id);
  const [name, setName] = useState(group?.name ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  if (!group) return null;
  const owner = group.ownerId === me;
  const busyFor = (key: string) => (b: boolean) => setBusy(b ? key : null);

  const leave = () =>
    confirm(
      `Leave ${group.name}?`,
      owner && group.memberIds.length > 1
        ? `${nameOf(group.memberIds.find((u) => u !== me) ?? '')} becomes the owner. Your past check-ins stay in the group.`
        : group.memberIds.length === 1
          ? 'You’re the last member, so leaving closes the group.'
          : 'Your past check-ins stay in the group.',
      'Leave',
      () =>
        act(async () => {
          await leaveGroup(db, me, group.id);
          router.navigate('/');
        }, busyFor('leave')),
    );

  return (
    <Screen padTop={false}>
      {owner ? (
        <>
          <Field label="Group name" value={name} onChangeText={setName} maxLength={MAX_GROUP_NAME} returnKeyType="done" />
          <Button
            label="Save name"
            kind="secondary"
            disabled={!name.trim() || name.trim() === group.name}
            busy={busy === 'name'}
            onPress={() => act(() => renameGroup(db, group.id, name), busyFor('name'))}
            style={{ marginTop: space.md }}
          />
        </>
      ) : (
        <T variant="heading">{group.name}</T>
      )}

      <SectionTitle>Invite code</SectionTitle>
      <Card style={{ alignItems: 'center' }}>
        <T variant="code" selectable>{group.inviteCode}</T>
        {owner ? (
          <>
            <T variant="caption" color="inkSoft" align="center" style={{ marginTop: space.sm }}>
              A new code replaces this one. Links with the old code stop working.
            </T>
            <Button
              label="Make a new code"
              kind="quiet"
              busy={busy === 'code'}
              onPress={() => act(() => newInviteCode(db, group), busyFor('code'))}
            />
          </>
        ) : null}
      </Card>

      <SectionTitle>{`Members (${group.memberIds.length})`}</SectionTitle>
      <Card>
        {group.memberIds.map((uid) => (
          <View key={uid} style={[styles.row, { gap: space.md, paddingVertical: space.sm }]}>
            <Avatar uid={uid} name={nameOf(uid)} size={38} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>{uid === me ? `${nameOf(uid)} (you)` : nameOf(uid)}</T>
              {uid === group.ownerId ? <T variant="caption" color="inkSoft">Owner</T> : null}
            </View>
            {owner && uid !== me ? (
              <Button
                label="Remove"
                kind="danger"
                busy={busy === uid}
                onPress={() =>
                  confirm(`Remove ${nameOf(uid)}?`, 'They can rejoin with the invite code or if a friend adds them.', 'Remove', () =>
                    act(() => removeMember(db, group.id, uid), busyFor(uid)),
                  )
                }
              />
            ) : null}
          </View>
        ))}
      </Card>

      <View style={{ marginTop: space.xl, gap: space.sm }}>
        <Button label="Leave group" kind="danger" busy={busy === 'leave'} onPress={leave} />
        {owner ? (
          <Button
            label="Delete group for everyone"
            kind="danger"
            busy={busy === 'delete'}
            onPress={() =>
              confirm(`Delete ${group.name}?`, 'Every member loses the group, along with its check-ins, comments and chat.', 'Delete', () =>
                act(async () => {
                  await deleteGroup(db, group);
                  router.navigate('/');
                }, busyFor('delete')),
              )
            }
          />
        ) : null}
      </View>
    </Screen>
  );
}
