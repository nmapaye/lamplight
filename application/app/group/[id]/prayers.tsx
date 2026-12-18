// A group's prayer requests. Anyone in the group adds one or marks that they're praying; the
// person who asked marks it answered or archives it, and admins can delete any request. Anyone
// can report someone else's request or block who posted it; requests from people you blocked are
// left out.
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { act } from '../../../src/act.ts';
import { addPrayer, deletePrayer, setPrayerStatus, setPraying, watchPrayers } from '../../../src/backend/prayers.ts';
import { LIMITS, type Prayer } from '../../../src/backend/types.ts';
import { canManage } from '../../../src/domain/groups.ts';
import { firstName, useSafety } from '../../../src/safety.tsx';
import { useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Avatar, Button, Card, Chip, Field, Screen, SectionTitle, T, styles } from '../../../src/ui.tsx';

export default function Prayers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, blocked, nameOf, photoOf, loadProfiles } = useReady();
  const group = groups.find((g) => g.id === id);
  const safety = useSafety();
  const [items, setItems] = useState<Prayer[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const busyFor = (key: string) => (b: boolean) => setBusy(b ? key : null);
  const admin = group ? canManage({ me, ownerId: group.ownerId, role: group.myRole }) : false;

  useEffect(() => {
    if (!id) return;
    return watchPrayers(db, id, setItems, () => setItems([]));
  }, [db, id]);

  const askers = (items ?? []).map((p) => p.uid).join(',');
  useEffect(() => {
    if (askers) loadProfiles(askers.split(','));
  }, [askers, loadProfiles]);

  if (!group) {
    return (
      <Screen padTop={false}>
        <T>This group is unavailable.</T>
      </Screen>
    );
  }

  const add = () =>
    act(async () => {
      await addPrayer(db, me, group.id, text);
      setText('');
    }, busyFor('add'));

  const more = (p: Prayer) => {
    const mine = p.uid === me;
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [];
    if (mine) {
      options.push(
        p.status === 'answered'
          ? { text: 'Mark as still open', onPress: () => void act(() => setPrayerStatus(db, group.id, p.id, 'open')) }
          : { text: 'Mark answered', onPress: () => void act(() => setPrayerStatus(db, group.id, p.id, 'answered')) },
        { text: 'Archive', onPress: () => void act(() => setPrayerStatus(db, group.id, p.id, 'archived')) },
      );
    }
    if (!mine) {
      options.push({
        text: 'Report',
        onPress: () => safety.report({ kind: 'prayer', about: p.uid, path: `groups/${group.id}/prayers/${p.id}`, text: p.text }),
      });
      options.push({ text: `Block ${firstName(nameOf(p.uid))}`, style: 'destructive', onPress: () => safety.block(p.uid) });
    }
    if (mine || admin) {
      options.push({ text: 'Delete', style: 'destructive', onPress: () => void act(() => deletePrayer(db, group.id, p.id)) });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Prayer request', undefined, options);
  };

  const shown = items?.filter((p) => !blocked.has(p.uid)) ?? null;

  return (
    <Screen padTop={false}>
      {safety.sheet}
      <Field
        label="Ask the group to pray"
        value={text}
        onChangeText={setText}
        multiline
        maxLength={LIMITS.prayer}
        placeholder="What would you like prayer for?"
      />
      <Button label="Share with the group" busy={busy === 'add'} disabled={!text.trim()} onPress={add} style={{ marginTop: space.md }} />

      <SectionTitle>Requests</SectionTitle>
      {shown === null ? (
        <T color="textSecondary">Loading…</T>
      ) : shown.length === 0 ? (
        <Card>
          <T color="textSecondary">Requests show here. Tap “Praying” to let someone know you are.</T>
        </Card>
      ) : (
        shown.map((p) => {
          const praying = Object.keys(p.praying).length;
          const mePraying = Boolean(p.praying[me]);
          return (
            <Card key={p.id} onPress={() => more(p)} accessibilityLabel={`Prayer request from ${nameOf(p.uid)}`}>
              <View style={[styles.row, { gap: space.md }]}>
                <Avatar name={nameOf(p.uid)} size={32} photo={photoOf(p.uid)} />
                <T variant="bodyStrong" style={{ flex: 1 }}>{p.uid === me ? 'You' : nameOf(p.uid)}</T>
                {p.status === 'answered' ? <Chip label="Answered" tone="complete" /> : null}
              </View>
              <T style={{ marginTop: space.sm }}>{p.text}</T>
              <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.md }]}>
                <T variant="caption" color="textSecondary">
                  {praying === 0 ? 'No one has marked praying yet' : praying === 1 ? '1 praying' : `${praying} praying`}
                </T>
                <Button
                  label={mePraying ? 'Praying ✓' : 'Praying'}
                  kind={mePraying ? 'secondary' : 'quiet'}
                  busy={busy === p.id}
                  onPress={() => act(() => setPraying(db, me, group.id, p.id, !mePraying), busyFor(p.id))}
                />
              </View>
            </Card>
          );
        })
      )}
    </Screen>
  );
}
