// Invite links (join/CODE and friend/CODE, lamplight:// or https) open screens that need you
// signed in with a profile. A link that arrives before then, including one that starts the app,
// is kept on the phone and its screen opens once you're ready.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { inviteLink, parseInvite } from './domain/codes.ts';

const KEY = 'lamplight.pendingInvite';

/** Whether you're signed in with a profile, so links open their screens straight away. */
let ready = false;
/** The link kept in this run, so it opens even before the phone has finished saving it. */
let kept: string | null = null;

/** Set by the root layout from the session. */
export function setInvitesReady(value: boolean): void {
  ready = value;
}

/**
 * The path an incoming link opens (see app/+native-intent.tsx). Before you're ready, an invite
 * is kept and opens nothing for now.
 */
export function routeIncomingLink(path: string): string | null {
  const invite = parseInvite(path);
  if (!invite?.kind) return path;
  if (ready) return invitePath(invite);
  savePendingInvite(inviteLink(invite.kind, invite.code)).catch(() => undefined);
  return null;
}

/** Keeps an invite link to open once you're ready; null forgets it. */
export async function savePendingInvite(link: string | null): Promise<void> {
  kept = link;
  if (link) await AsyncStorage.setItem(KEY, link);
  else await AsyncStorage.removeItem(KEY);
}

/** The screen for the kept invite, such as /join/ABC234, and forgets it. Null if there isn't one. */
export async function takePendingInvite(): Promise<string | null> {
  const link = kept ?? (await AsyncStorage.getItem(KEY));
  kept = null;
  if (!link) return null;
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
  const invite = parseInvite(link);
  if (!invite?.kind) return null;
  return invitePath(invite);
}

function invitePath(invite: { kind: 'group' | 'friend' | null; code: string }): string {
  return `/${invite.kind === 'group' ? 'join' : 'friend'}/${invite.code}`;
}
