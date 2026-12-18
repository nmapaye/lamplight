// The people you blocked, each with Unblock. Their posts, comments, friend requests and nudges
// are hidden everywhere in the app, and they aren't told.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { act } from '../src/act.ts';
import { unblockPerson } from '../src/backend/settings.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Avatar, Button, Card, Divider, Empty, Row, Screen, T } from '../src/ui.tsx';

export default function Blocked() {
  const { db, me, blocked, nameOf, photoOf, loadProfiles } = useReady();
  const [busy, setBusy] = useState<string | null>(null);
  const people = [...blocked];
  const key = people.join(',');

  useEffect(() => {
    if (key) loadProfiles(key.split(','));
  }, [key, loadProfiles]);

  return (
    <Screen padTop={false}>
      <T color="textSecondary" style={{ marginTop: space.xs, marginBottom: space.lg }}>
        You don’t see posts, comments or friend requests from people you block. They aren’t told.
      </T>
      {people.length === 0 ? (
        <Empty title="No one blocked" body="Block someone from their profile, or from something they posted." />
      ) : (
        <Card style={{ paddingVertical: space.sm }}>
          {people.map((uid, i) => (
            <View key={uid}>
              {i > 0 ? <Divider /> : null}
              <Row
                leading={<Avatar name={nameOf(uid)} size={36} photo={photoOf(uid)} />}
                title={nameOf(uid)}
                trailing={
                  <Button
                    label="Unblock"
                    kind="secondary"
                    busy={busy === uid}
                    onPress={() => act(() => unblockPerson(db, me, uid), (b) => setBusy(b ? uid : null))}
                    style={{ minHeight: 44, paddingHorizontal: space.lg }}
                  />
                }
              />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
