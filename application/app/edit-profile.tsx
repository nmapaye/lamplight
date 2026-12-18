// Edit profile: your photo, name, username and favorite verse. Done saves them.
import { useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { act } from '../src/act.ts';
import { renameProfile, setFavoriteVerse, setProfilePhoto, setUsername } from '../src/backend/profiles.ts';
import { LIMITS } from '../src/backend/types.ts';
import { USERNAME_MAX, normalizeUsername, usernameProblem } from '../src/domain/usernames.ts';
import { pickAvatar } from '../src/photo.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Avatar, Button, Field, Screen, T, TextButton, styles } from '../src/ui.tsx';

export default function EditProfile() {
  const { db, me, profile, groups, photoOf } = useReady();
  const [name, setName] = useState(profile?.name ?? '');
  const [username, setUsernameText] = useState(profile?.username ?? '');
  const [verse, setVerse] = useState(profile?.verse ?? '');
  const [busy, setBusy] = useState<'save' | 'photo' | null>(null);
  const photo = photoOf(me);
  const usernameIssue = username ? usernameProblem(username) : null;
  const canSave = Boolean(name.trim()) && usernameIssue === null;

  const changePhoto = () =>
    act(async () => {
      const picked = await pickAvatar();
      if (picked) await setProfilePhoto(db, me, picked);
    }, (b) => setBusy(b ? 'photo' : null));

  // Only what changed is written; the username goes last since it's the one that can be taken.
  const save = () =>
    act(async () => {
      if (name.trim() !== profile?.name) await renameProfile(db, me, name, groups.map((g) => g.id));
      if (verse.trim() !== (profile?.verse ?? '')) await setFavoriteVerse(db, me, verse);
      if (username && username !== profile?.username) await setUsername(db, me, username);
      router.back();
    }, (b) => setBusy(b ? 'save' : null));

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ headerRight: () => <TextButton label="Done" busy={busy === 'save'} disabled={!canSave} onPress={save} style={{ paddingHorizontal: space.sm }} /> }} />
      <View style={{ alignItems: 'center' }}>
        <Avatar name={name || (profile?.name ?? '')} size={96} photo={photo} />
        <View style={styles.row}>
          <TextButton label={photo ? 'Change photo' : 'Add a photo'} busy={busy === 'photo'} onPress={changePhoto} />
          {photo ? <Button label="Remove" kind="danger" onPress={() => act(() => setProfilePhoto(db, me, null))} /> : null}
        </View>
      </View>

      <Field label="Name" value={name} onChangeText={setName} maxLength={LIMITS.name} returnKeyType="done" />
      <Field
        label="Username"
        value={username}
        onChangeText={(t) => setUsernameText(normalizeUsername(t))}
        placeholder="yourname"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={USERNAME_MAX}
        returnKeyType="done"
      />
      <T variant="caption" color={usernameIssue ? 'danger' : 'textSecondary'} style={{ marginTop: space.xs }}>
        {usernameIssue ?? 'Friends can add you by your username.'}
      </T>

      <Field
        label="Favorite verse"
        value={verse}
        onChangeText={setVerse}
        placeholder="John 15:5"
        maxLength={LIMITS.verse}
        returnKeyType="done"
      />
      <Button label="Done" busy={busy === 'save'} disabled={!canSave} onPress={save} style={{ marginTop: space.xl }} />
    </Screen>
  );
}
