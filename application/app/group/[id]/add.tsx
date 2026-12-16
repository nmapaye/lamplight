import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { act } from '../../../src/act.ts';
import { addMembers, membersByIds } from '../../../src/backend/groups.ts';
import { countHiddenSelections, filterPeopleByName, retainEligibleSelections } from '../../../src/domain/peopleSearch.ts';
import { usePeopleSearch } from '../../../src/Friends.tsx';
import { groupInviteMessage } from '../../../src/links.ts';
import { useReady } from '../../../src/session.tsx';
import { palette, radius, space } from '../../../src/theme.ts';
import { Avatar, Button, Card, Icon, Loading, Screen, SearchField, SectionTitle, T, styles } from '../../../src/ui.tsx';

export default function AddMembers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, groups, friends, nameOf, photoOf, memberCounts, refreshCounts } = useReady();
  const group = groups.find((g) => g.id === id);
  const [inGroup, setInGroup] = useState<Set<string> | null>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!id) return;
    let live = true;
    membersByIds(db, id, friends)
      .then((found) => live && setInGroup(new Set(found.map((m) => m.uid))))
      .catch(() => live && setInGroup(new Set()));
    return () => {
      live = false;
    };
  }, [db, id, friends]);

  const candidates = useMemo(() => (group && inGroup ? friends.filter((f) => !inGroup.has(f)) : []), [group, inGroup, friends]);
  const { visible: showSearch, query, setQuery } = usePeopleSearch(candidates);
  const shown = useMemo(() => filterPeopleByName(candidates, nameOf, query), [candidates, nameOf, query]);
  const picked = useMemo(() => retainEligibleSelections(selection, candidates), [selection, candidates]);
  if (picked.length !== selection.length) setSelection(picked);

  if (!group) return null;
  const count = memberCounts[group.id];
  const hiddenPicks = countHiddenSelections(picked, shown);
  const allShownPicked = shown.length > 0 && shown.every((uid) => picked.includes(uid));
  const toggle = (uid: string) => setSelection((p) => (p.includes(uid) ? p.filter((x) => x !== uid) : [...p, uid]));

  const add = () =>
    act(async () => {
      const result = await addMembers(db, group.id, picked.map((uid) => ({ uid })));
      setSelection([]);
      setInGroup((s) => new Set([...(s ?? []), ...result.added]));
      refreshCounts();
      if (result.failed.length) {
        Alert.alert(
          `Added ${result.added.length}`,
          `${result.failed.map(nameOf).join(', ')} couldn’t be added. Check that you’re still friends.`,
        );
      } else router.back();
    }, setBusy);

  const share = () => Share.share({ message: groupInviteMessage(group.name, group.inviteCode) }).catch(() => undefined);
  const copy = async () => {
    await Clipboard.setStringAsync(group.inviteCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Screen padTop={false}>
      <T variant="heading">{group.name}</T>
      {count !== undefined ? (
        <T color="textSecondary" style={{ marginTop: space.xs }}>
          {count} {count === 1 ? 'member' : 'members'}
        </T>
      ) : null}

      <SectionTitle>Invite with a link</SectionTitle>
      <Card style={{ alignItems: 'center' }}>
        <T color="textSecondary" align="center">
          {group.joinMode === 'approval'
            ? 'Anyone with the link or code can ask to join, and an admin lets them in.'
            : 'Anyone with the link or code joins straight away.'}
        </T>
        <Pressable accessibilityRole="button" accessibilityLabel={`Copy code ${group.inviteCode}`} onPress={copy} style={{ marginTop: space.md }}>
          <T variant="code" selectable>{group.inviteCode}</T>
        </Pressable>
        <T variant="caption" color="accent">{copied ? 'Copied' : 'Tap the code to copy it'}</T>
        <Button label="Share invite" icon="square.and.arrow.up" onPress={share} style={{ marginTop: space.md, alignSelf: 'stretch' }} />
      </Card>

      <SectionTitle>Add from your friends</SectionTitle>
      {!inGroup ? (
        <Loading />
      ) : !showSearch ? (
        <Card>
          <T color="textSecondary">
            {friends.length === 0 ? 'Once you add friends, you can put them in this group with one tap.' : 'All your friends are in this group.'}
          </T>
          <Button label="Add a friend" kind="secondary" icon="person.badge.plus" onPress={() => router.push('/add-friend')} style={{ marginTop: space.md }} />
        </Card>
      ) : (
        <Card>
          <SearchField value={query} onChange={setQuery} placeholder="Search by name" label="Search friends to add" />
          {shown.length === 0 ? <T color="textSecondary" style={{ marginVertical: space.md }}>No one matches “{query.trim()}”.</T> : null}
          {shown.map((uid) => {
            const on = picked.includes(uid);
            return (
              <Pressable
                key={uid}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={nameOf(uid)}
                onPress={() => toggle(uid)}
                style={[styles.row, { gap: space.md, paddingVertical: space.sm }]}
              >
                <Avatar name={nameOf(uid)} photo={photoOf(uid)} size={42} />
                <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{nameOf(uid)}</T>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: radius.round,
                    borderWidth: 2,
                    borderColor: on ? palette.accent : palette.border,
                    backgroundColor: on ? palette.accent : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on ? <Icon name="checkmark" size={14} color="onAccent" /> : null}
                </View>
              </Pressable>
            );
          })}
          {hiddenPicks > 0 ? (
            <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>
              {hiddenPicks} picked {hiddenPicks === 1 ? 'friend is' : 'friends are'} hidden by this search.
            </T>
          ) : null}
          <View style={[styles.row, { gap: space.sm, marginTop: space.md }]}>
            <Button
              label={allShownPicked ? 'Clear' : 'Select all'}
              disabled={shown.length === 0}
              kind="quiet"
              onPress={() => setSelection((p) => (allShownPicked ? p.filter((uid) => !shown.includes(uid)) : [...new Set([...p, ...shown])]))}
            />
            <Button
              label={picked.length === 0 ? 'Pick friends to add' : `Add ${picked.length}`}
              disabled={picked.length === 0}
              busy={busy}
              onPress={add}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      )}
    </Screen>
  );
}
