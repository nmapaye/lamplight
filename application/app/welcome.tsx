import { useState } from 'react';
import { act } from '../src/act.ts';
import { signOut } from '../src/auth.ts';
import { createProfile } from '../src/backend/profiles.ts';
import { useSession } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Field, Screen, T } from '../src/ui.tsx';
import { LIMITS } from '../src/backend/types.ts';

export default function Welcome() {
  const { db, user, suggestedName } = useSession();
  const [name, setName] = useState(suggestedName ?? '');
  const [busy, setBusy] = useState(false);
  const save = () =>
    act(async () => {
      if (!db || !user) return;
      await createProfile(db, user.uid, name);
    }, setBusy);

  return (
    <Screen>
      <T variant="title">What should friends call you?</T>
      <T color="inkSoft" style={{ marginTop: space.sm }}>
        Your groups see this name next to your check-ins. You can change it later in Settings.
      </T>
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="First name"
        autoFocus
        maxLength={LIMITS.name}
        textContentType="givenName"
        returnKeyType="done"
        onSubmitEditing={() => name.trim() && save()}
      />
      <Button label="Continue" onPress={save} busy={busy} disabled={!name.trim()} style={{ marginTop: space.xl }} />
      <Button label="Use a different Apple ID" kind="quiet" onPress={() => act(signOut)} style={{ marginTop: space.sm }} />
    </Screen>
  );
}
