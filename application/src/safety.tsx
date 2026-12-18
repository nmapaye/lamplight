// Reporting and blocking, shared by every screen that shows someone else's posts or profile.
// useSafety gives a screen `report` (opens the report sheet), `block` (asks first), `unblock` and
// `menu` (Report and Block in one action sheet). Render its `sheet`.
import { useState } from 'react';
import { Alert } from 'react-native';
import { act, confirm } from './act.ts';
import { recordBlock, sendReport, type ReportTarget } from './backend/reports.ts';
import { blockPerson, unblockPerson } from './backend/settings.ts';
import { REPORT_REASONS, type ReportKind, type ReportReason } from './backend/types.ts';
import { useReady } from './session.tsx';
import { BottomSheet, useAfterClose } from './sheets.tsx';
import { space } from './theme.ts';
import { Button, Icon, Row, T } from './ui.tsx';

export type { ReportTarget };

const REASON_LABELS: Record<ReportReason, string> = {
  offensive: 'Offensive or inappropriate',
  harassment: 'Harassment or bullying',
  spam: 'Spam or a scam',
  other: 'Something else',
};

export const KIND_LABELS: Record<ReportKind, string> = {
  message: 'message',
  prayer: 'prayer request',
  checkin: 'quiet time',
  comment: 'comment',
  profile: 'profile',
  group: 'group',
};

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function useSafety() {
  const { db, me, blocked, friendships, nameOf } = useReady();
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const { after, onDismiss } = useAfterClose();

  /** Asks, then blocks `uid` and ends any friendship or request between you. */
  const block = (uid: string, onDone?: () => void) =>
    confirm(
      `Block ${nameOf(uid)}?`,
      'You won’t see their messages, prayer requests, quiet times or comments, and you won’t be friends anymore. They aren’t told.',
      'Block',
      () =>
        void act(async () => {
          await blockPerson(db, me, uid, { blockedCount: blocked.size, friendship: friendships.some((f) => f.members.includes(uid)) });
          // The block is already saved; telling the team is extra, so a failure here isn't shown.
          await recordBlock(db, me, uid).catch(() => undefined);
          onDone?.();
        }),
    );

  const unblock = (uid: string) => act(() => unblockPerson(db, me, uid));

  const report = (next: ReportTarget) => {
    setReason(null);
    setSent(false);
    setTarget(next);
  };

  /** An action sheet with Report and Block (or Unblock) for someone else's post or profile. */
  const menu = (next: ReportTarget) => {
    const first = firstName(nameOf(next.about));
    Alert.alert(nameOf(next.about), undefined, [
      { text: `Report ${KIND_LABELS[next.kind]}`, onPress: () => report(next) },
      blocked.has(next.about)
        ? { text: `Unblock ${first}`, onPress: () => void unblock(next.about) }
        : { text: `Block ${first}`, style: 'destructive', onPress: () => block(next.about) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const close = () => setTarget(null);
  const send = () => {
    if (!target || !reason) return;
    void act(async () => {
      await sendReport(db, me, target, reason);
      setSent(true);
    }, setBusy);
  };

  const about = target?.about ?? '';
  const sheet = (
    <BottomSheet
      openKey={target}
      onClose={close}
      onDismiss={onDismiss}
      title={sent ? 'Report sent' : `Report ${target ? KIND_LABELS[target.kind] : ''}`}
      subtitle={sent || !target ? undefined : target.kind === 'profile' ? nameOf(about) : `From ${nameOf(about)}`}
      contentStyle={{ paddingHorizontal: space.xl, gap: space.sm }}
    >
      {sent ? (
        <>
          <T color="textSecondary">The Wellspring team reviews reports and removes posts and people that break the rules.</T>
          {!blocked.has(about) ? (
            <Button
              label={`Block ${firstName(nameOf(about))}`}
              kind="secondary"
              onPress={() => {
                after(() => block(about));
                close();
              }}
              style={{ marginTop: space.sm }}
            />
          ) : null}
          <Button label="Done" kind="quiet" onPress={close} />
        </>
      ) : (
        <>
          <T variant="label">Why are you reporting it?</T>
          {REPORT_REASONS.map((r) => (
            <Row
              key={r}
              title={REASON_LABELS[r]}
              onPress={() => setReason(r)}
              accessibilityLabel={`${REASON_LABELS[r]}${reason === r ? ', selected' : ''}`}
              trailing={reason === r ? <Icon name="checkmark" size={18} color="accent" /> : null}
            />
          ))}
          <Button label="Send report" busy={busy} disabled={!reason} onPress={send} style={{ marginTop: space.sm }} />
        </>
      )}
    </BottomSheet>
  );

  return { report, block, unblock, menu, sheet };
}
