import { useState } from 'react';
import { Share, View } from 'react-native';
import { act } from './act.ts';
import { requestFriendByCode, type FriendRequestResult } from './backend/friends.ts';
import { CODE_LENGTH, inviteLink, normalizeCode, parseInvite } from './domain/codes.ts';
import { useReady } from './session.tsx';
import { space } from './theme.ts';
import { Button, Card, Field, Screen, SectionTitle, T } from './ui.tsx';

const RESULT: Record<FriendRequestResult, string> = {
  sent: 'Request sent. You’ll be friends as soon as they accept.',
  accepted: 'They had already asked you, so you’re friends now.',
  'already-friends': 'You’re already friends.',
  'already-sent': 'Your request is waiting for them to accept.',
};

export function FriendForm({ initialCode = '' }: { initialCode?: string }) {
  const { db, me, profile } = useReady();
  const [code, setCode] = useState(normalizeCode(initialCode));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const ready = code.length === CODE_LENGTH;

  const send = () =>
    act(async () => {
      setResult(null);
      const r = await requestFriendByCode(db, me, code);
      setResult(RESULT[r]);
      setCode('');
    }, setBusy);

  const share = () =>
    profile &&
    Share.share({
      message: `Add me on Lamplight so we can read the Bible together. My friend code is ${profile.friendCode}: ${inviteLink('friend', profile.friendCode)}`,
    }).catch(() => undefined);

  return (
    <Screen padTop={false}>
      <T color="inkSoft">Friends can add each other to groups and see each other’s check-ins. You don’t need a group in common.</T>
      <Field
        label="Their friend code"
        value={code}
        onChangeText={(t) => {
          setResult(null);
          const link = parseInvite(t);
          setCode(link?.code ?? normalizeCode(t).slice(0, CODE_LENGTH));
        }}
        placeholder="ABC234"
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus={!initialCode}
        style={{ fontSize: 24, letterSpacing: 4, fontWeight: '700' }}
        returnKeyType="send"
        onSubmitEditing={() => ready && send()}
      />
      <Button label="Send friend request" onPress={send} busy={busy} disabled={!ready} style={{ marginTop: space.lg }} />
      {result ? <T color="done" align="center" style={{ marginTop: space.md }}>{result}</T> : null}

      {profile ? (
        <>
          <SectionTitle>Or send them yours</SectionTitle>
          <Card style={{ alignItems: 'center' }}>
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
