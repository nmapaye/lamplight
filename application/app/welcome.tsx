// Setting up your profile after Sign in with Apple: a username, a name to go by (Apple's when it
// gives one; without one you go by your username), and agreeing to the Terms of Use.
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import type { Firestore } from 'firebase/firestore';
import { act } from '../src/act.ts';
import { signOut } from '../src/auth.ts';
import { createProfile, lookupUsername } from '../src/backend/profiles.ts';
import { USERNAME_MAX, normalizeUsername, suggestUsername, usernameProblem } from '../src/domain/usernames.ts';
import { useSession } from '../src/session.tsx';
import { sizes, space } from '../src/theme.ts';
import { Button, Field, Icon, Screen, T, styles } from '../src/ui.tsx';
import { LIMITS } from '../src/backend/types.ts';

/** Whether someone already has `username`, checked a moment after it stops changing; null until known. */
function useTaken(db: Firestore | null, username: string, valid: boolean): boolean | null {
  const [found, setFound] = useState<{ username: string; taken: boolean } | null>(null);
  useEffect(() => {
    if (!db || !valid) return;
    let live = true;
    const timer = setTimeout(() => {
      lookupUsername(db, username)
        .then((uid) => live && setFound({ username, taken: uid !== null }))
        .catch(() => undefined);
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [db, username, valid]);
  return found?.username === username ? found.taken : null;
}

export default function Welcome() {
  const { db, user, suggestedName } = useSession();
  const [name, setName] = useState(suggestedName ?? '');
  // Follows the name until you type a username of your own.
  const [ownUsername, setOwnUsername] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const username = ownUsername ?? suggestUsername(name);
  const issue = username ? usernameProblem(username) : null;
  const taken = useTaken(db, username, Boolean(username) && issue === null);
  const ready = Boolean(username) && issue === null && taken !== true && agreed;

  const save = () =>
    act(async () => {
      if (!db || !user) return;
      await createProfile(db, user.uid, name.trim() || username, Math.random, username);
    }, setBusy);

  return (
    <Screen>
      <T variant="title">What should friends call you?</T>
      <T color="textSecondary" style={{ marginTop: space.sm }}>
        Your groups see your name next to your check-ins. Leave it blank to go by your username. You can
        change both later in Edit profile.
      </T>
      <Field
        label="Name (optional)"
        value={name}
        onChangeText={setName}
        placeholder="First name"
        autoFocus
        maxLength={LIMITS.name}
        textContentType="givenName"
        returnKeyType="done"
        onSubmitEditing={() => ready && save()}
      />
      <Field
        label="Username"
        value={username}
        onChangeText={(t) => setOwnUsername(normalizeUsername(t))}
        placeholder="yourname"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={USERNAME_MAX}
        returnKeyType="done"
        onSubmitEditing={() => ready && save()}
      />
      <T variant="caption" color="textSecondary" style={{ marginTop: space.xs }}>
        {issue ?? (taken ? 'That username is taken. Try another.' : 'Only you can have it. Friends can add you by it. You can change it later in Edit profile.')}
      </T>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed }}
        accessibilityLabel="I agree to the Terms of Use and the Privacy Policy"
        onPress={() => setAgreed((on) => !on)}
        style={[styles.row, { alignItems: 'flex-start', gap: space.md, marginTop: space.xl, minHeight: sizes.touch }]}
      >
        <Icon name={agreed ? 'checkmark.square.fill' : 'square'} size={24} color={agreed ? 'accent' : 'iconInactive'} />
        <View style={{ flex: 1 }}>
          <T>
            I agree to the{' '}
            <T variant="bodyStrong" color="accent" accessibilityRole="link" onPress={() => router.push('/legal/terms')}>Terms of Use</T>
            {' '}and the{' '}
            <T variant="bodyStrong" color="accent" accessibilityRole="link" onPress={() => router.push('/legal/privacy')}>Privacy Policy</T>
            .
          </T>
          <T variant="caption" color="textSecondary" style={{ marginTop: space.xs }}>
            There is no tolerance for objectionable content or abusive people. Posts can be reported and people blocked.
          </T>
        </View>
      </Pressable>
      <Button label="Continue" onPress={save} busy={busy} disabled={!ready} style={{ marginTop: space.lg }} />
      <Button label="Use a different Apple ID" kind="quiet" onPress={() => act(signOut)} style={{ marginTop: space.sm }} />
    </Screen>
  );
}
