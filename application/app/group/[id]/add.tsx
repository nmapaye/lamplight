import { useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { act } from '../../../src/act.ts';
import { addMembers } from '../../../src/backend/groups.ts';
import { inviteLink } from '../../../src/domain/codes.ts';
import { MAX_GROUP_SIZE, seatsLeft } from '../../../src/domain/groups.ts';
import { useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Avatar, Button, Card, Icon, Screen, SectionTitle, T, styles, useTheme } from '../../../src/ui.tsx';

export default function AddMembers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, friends, nameOf } = useReady();
  const { palette } = useTheme();
  const group = groups.find((g) => g.id === id);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!group) return null;

  const left = seatsLeft(group.memberIds.length);
  const candidates = friends.filter((f) => !group.memberIds.includes(f)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const toggle = (uid: string) =>
    setPicked((p) => (p.includes(uid) ? p.filter((x) => x !== uid) : p.length < left ? [...p, uid] : p));

  const add = () =>
    act(async () => {
      const result = await addMembers(db, me, group.id, picked);
      setPicked([]);
      const notes: string[] = [];
      if (result.full.length) notes.push(`${result.full.map(nameOf).join(', ')} didn’t fit; the group reached 12.`);
      if (result.failed.length) notes.push(`${result.failed.map(nameOf).join(', ')} couldn’t be added. Check that you’re still friends.`);
      if (notes.length) Alert.alert(`Added ${result.added.length}`, notes.join('\n'));
      else router.back();
    }, setBusy);

  const link = inviteLink('group', group.inviteCode);
  const share = () =>
    Share.share({ message: `Join “${group.name}” on Lamplight to read the Bible with us. Code ${group.inviteCode}: ${link}` }).catch(() => undefined);
  const copy = async () => {
    await Clipboard.setStringAsync(group.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Screen padTop={false}>
      <T variant="heading">{group.name}</T>
      <T color="inkSoft" style={{ marginTop: space.xs }}>
        {group.memberIds.length} of {MAX_GROUP_SIZE} members · {left} {left === 1 ? 'seat' : 'seats'} left
      </T>

      <SectionTitle>Add from your friends</SectionTitle>
      {candidates.length === 0 ? (
        <Card>
          <T color="inkSoft">
            {friends.length === 0 ? 'Once you add friends, you can put them in this group with one tap.' : 'All your friends are already in this group.'}
          </T>
          <Button label="Add a friend" kind="secondary" icon="person.badge.plus" onPress={() => router.push('/add-friend')} style={{ marginTop: space.md }} />
        </Card>
      ) : (
        <Card>
          {candidates.map((uid) => {
            const on = picked.includes(uid);
            const blocked = !on && picked.length >= left;
            return (
              <Pressable
                key={uid}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: blocked }}
                accessibilityLabel={nameOf(uid)}
                disabled={blocked}
                onPress={() => toggle(uid)}
                style={[styles.row, { gap: space.md, paddingVertical: space.sm, opacity: blocked ? 0.4 : 1 }]}
              >
                <Avatar uid={uid} name={nameOf(uid)} size={42} />
                <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{nameOf(uid)}</T>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    borderWidth: 2,
                    borderColor: on ? palette.lamp : palette.divider,
                    backgroundColor: on ? palette.lamp : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on ? <Icon name="checkmark" size={14} color="onLamp" /> : null}
                </View>
              </Pressable>
            );
          })}
          <Button
            label={picked.length === 0 ? 'Pick friends to add' : `Add ${picked.length} to ${group.name}`}
            disabled={picked.length === 0}
            busy={busy}
            onPress={add}
            style={{ marginTop: space.md }}
          />
        </Card>
      )}

      <SectionTitle>Invite with a code</SectionTitle>
      <Card style={{ alignItems: 'center' }}>
        <T color="inkSoft" align="center">Anyone with this code can join until the group has 12 people.</T>
        <Pressable accessibilityRole="button" accessibilityLabel={`Copy code ${group.inviteCode}`} onPress={copy} style={{ marginTop: space.md }}>
          <T variant="code" selectable>{group.inviteCode}</T>
        </Pressable>
        <T variant="caption" color="lampText">{copied ? 'Copied' : 'Tap the code to copy it'}</T>
        <Button label="Share invite" icon="square.and.arrow.up" kind="secondary" onPress={share} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
      </Card>
    </Screen>
  );
}
