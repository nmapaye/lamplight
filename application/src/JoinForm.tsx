import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { act } from './act.ts';
import { cancelRequest, joinGroupByCode, type JoinResult } from './backend/groups.ts';
import { CODE_LENGTH, normalizeCode, parseInvite } from './domain/codes.ts';
import { useReady } from './session.tsx';
import { space, typography } from './theme.ts';
import { Button, Card, Field, Screen, T } from './ui.tsx';

/** How long a group you joined can take to show in your groups before its page opens anyway, in ms. */
const JOIN_WAIT = 8000;

export function JoinForm({ initialCode = '' }: { initialCode?: string }) {
  const { db, me, meNamed, groups } = useReady();
  const [code, setCode] = useState(normalizeCode(initialCode));
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState<JoinResult | null>(null);
  // The group you joined. Its page opens once it shows in your groups, so it doesn't open empty.
  const [joined, setJoined] = useState<string | null>(null);
  const opened = useRef(false);
  const join = () =>
    act(async () => {
      const result = await joinGroupByCode(db, meNamed, code);
      if (result.outcome === 'requested') {
        setRequested(result);
        return;
      }
      setJoined(result.groupId);
    }, setBusy);

  const arrived = joined !== null && groups.some((g) => g.id === joined);
  useEffect(() => {
    if (!joined) return;
    const open = () => {
      if (opened.current) return;
      opened.current = true;
      router.dismiss();
      router.push(`/group/${joined}`);
    };
    if (arrived) {
      open();
      return;
    }
    const timer = setTimeout(open, JOIN_WAIT);
    return () => clearTimeout(timer);
  }, [joined, arrived]);

  const onChange = (text: string) => {
    const link = parseInvite(text);
    setCode(link?.code ?? normalizeCode(text).slice(0, CODE_LENGTH));
  };
  const ready = code.length === CODE_LENGTH;

  if (requested) {
    return (
      <Screen padTop={false}>
        <Card>
          <T variant="heading">Request sent to {requested.name}</T>
          <T color="textSecondary" style={{ marginTop: space.sm }}>
            An admin lets you in. The group shows in People once they do.
          </T>
        </Card>
        <Button label="Done" onPress={() => router.dismiss()} style={{ marginTop: space.lg }} />
        <Button
          label="Cancel request"
          kind="quiet"
          busy={busy}
          onPress={() => act(async () => {
            await cancelRequest(db, me, requested.groupId);
            setRequested(null);
          }, setBusy)}
        />
      </Screen>
    );
  }

  return (
    <Screen padTop={false}>
      <T color="textSecondary">Enter the 6-character code from a group member, or paste their invite link.</T>
      <Field
        label="Group code"
        value={code}
        onChangeText={onChange}
        placeholder="ABC234"
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus={!initialCode}
        style={typography.code}
        returnKeyType="join"
        onSubmitEditing={() => ready && join()}
      />
      <Button label="Join group" onPress={join} busy={busy || joined !== null} disabled={!ready} style={{ marginTop: space.xl }} />
      {groups.length > 0 ? (
        <T variant="caption" color="iconInactive" align="center" style={{ marginTop: space.md }}>
          You’re in {groups.length} {groups.length === 1 ? 'group' : 'groups'}. Joining adds one more.
        </T>
      ) : null}
    </Screen>
  );
}
