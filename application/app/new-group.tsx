import { useState } from 'react';
import { router } from 'expo-router';
import { act } from '../src/act.ts';
import { createGroup } from '../src/backend/groups.ts';
import { MAX_GROUP_NAME, MAX_GROUP_SIZE } from '../src/domain/groups.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Field, Screen, T } from '../src/ui.tsx';

export default function NewGroup() {
  const { db, me } = useReady();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const create = () =>
    act(async () => {
      const group = await createGroup(db, me, name);
      router.dismiss();
      router.push(`/group/${group.id}`);
      router.push(`/group/${group.id}/add`);
    }, setBusy);

  return (
    <Screen padTop={false}>
      <T color="inkSoft">Groups hold up to {MAX_GROUP_SIZE} people. Next you’ll add friends or share a code.</T>
      <Field
        label="Group name"
        value={name}
        onChangeText={setName}
        placeholder="Morning readers"
        autoFocus
        maxLength={MAX_GROUP_NAME}
        returnKeyType="done"
        onSubmitEditing={() => name.trim() && create()}
      />
      <Button label="Create group" onPress={create} busy={busy} disabled={!name.trim()} style={{ marginTop: space.xl }} />
    </Screen>
  );
}
