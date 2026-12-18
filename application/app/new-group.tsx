import { useState } from 'react';
import { router } from 'expo-router';
import { act } from '../src/act.ts';
import { createGroup } from '../src/backend/groups.ts';
import type { JoinMode } from '../src/backend/types.ts';
import { MAX_GROUP_NAME } from '../src/domain/groups.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Field, Screen, Segmented, T } from '../src/ui.tsx';

export default function NewGroup() {
  const { db, meNamed } = useReady();
  const [name, setName] = useState('');
  const [joinMode, setJoinMode] = useState<JoinMode>('open');
  const [busy, setBusy] = useState(false);
  const create = () =>
    act(async () => {
      const group = await createGroup(db, meNamed, { name, joinMode });
      router.dismiss();
      router.push(`/group/${group.id}`);
      router.push(`/group/${group.id}/add`);
    }, setBusy);

  return (
    <Screen padTop={false}>
      <T color="textSecondary">Groups have no size limit. Next you’ll add friends or share a code.</T>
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
      <T variant="label" color="textSecondary" style={{ marginTop: space.lg }}>Who can join</T>
      <Segmented
        value={joinMode}
        options={[
          { value: 'open', label: 'Anyone with the code' },
          { value: 'approval', label: 'Admins approve' },
        ]}
        onChange={setJoinMode}
      />
      <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>
        {joinMode === 'open'
          ? 'People with the code or invite link join right away.'
          : 'People with the code send a request, and any admin lets them in.'}
      </T>
      <Button label="Create group" onPress={create} busy={busy} disabled={!name.trim()} style={{ marginTop: space.xl }} />
    </Screen>
  );
}
