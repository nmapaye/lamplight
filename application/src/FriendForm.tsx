import { useState } from 'react';
import { Share, View } from 'react-native';
import { act } from './act.ts';
import { requestFriendByCodeOrUsername, type FriendRequestResult } from './backend/friends.ts';
import { isValidCode, normalizeCode, parseInvite } from './domain/codes.ts';
import { isValidUsername, normalizeUsername } from './domain/usernames.ts';
import { friendInviteMessage } from './links.ts';
import { useReady } from './session.tsx';
import { fonts, space, typography } from './theme.ts';
import { Button, Card, Field, Screen, SectionTitle, T } from './ui.tsx';

const RESULT: Record<FriendRequestResult, string> = {
  sent: 'Request sent. You’ll be friends as soon as they accept.',
  accepted: 'They had already asked you, so you’re friends now.',
  'already-friends': 'You’re already friends.',
  'already-sent': 'Your request is waiting for them to accept.',
};

export function FriendForm({ initialCode = '' }: { initialCode?: string }) {
  const { db, me, profile } = useReady();
  // A friend code or a username, as typed.
  const [entry, setEntry] = useState(normalizeCode(initialCode));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const ready = isValidCode(normalizeCode(entry)) || isValidUsername(normalizeUsername(entry));

  const send = () =>
    act(async () => {
      setResult(null);
      const r = await requestFriendByCodeOrUsername(db, me, entry);
      setResult(RESULT[r]);
      setEntry('');
    }, setBusy);

  const share = () =>
    profile &&
    // The same message as the profile's Share: the website link once there is one, and the code.
    Share.share({ message: friendInviteMessage(profile.friendCode) }).catch(() => undefined);

  return (
    <Screen padTop={false}>
      <T color="textSecondary">Friends can add each other to groups and see each other’s quiet times. You don’t need a group in common.</T>
      <Field
        label="Their username or friend code"
        value={entry}
        onChangeText={(t) => {
          setResult(null);
          // A pasted link or invite message becomes its code; anything typed stays as typed.
          const link = parseInvite(t);
          setEntry(link && link.code !== normalizeCode(t.trim()) ? link.code : t.trim());
        }}
        placeholder="@name or ABC234"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={!initialCode}
        style={{ fontFamily: fonts.sansStrong, fontSize: typography.heading.fontSize }}
        returnKeyType="send"
        onSubmitEditing={() => ready && send()}
      />
      <Button label="Send friend request" onPress={send} busy={busy} disabled={!ready} style={{ marginTop: space.lg }} />
      {result ? <T color="complete" align="center" style={{ marginTop: space.md }}>{result}</T> : null}

      {profile ? (
        <>
          <SectionTitle>Or send them yours</SectionTitle>
          <Card style={{ alignItems: 'center' }}>
            {profile.username ? <T variant="heading" selectable>@{profile.username}</T> : null}
            <T variant="code" selectable>{profile.friendCode}</T>
            <View style={{ alignSelf: 'stretch', marginTop: space.md }}>
              <Button label="Share your code" kind="secondary" icon="square.and.arrow.up" onPress={share} />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
