// Addresses the build is configured with, from application/.env (see docs/TESTFLIGHT.md).
import { resolveLinkHost } from '../link-host.cjs';
import { inviteLink } from './domain/codes.ts';

/** The Firebase Hosting site that serves the join page and universal links, e.g. wellspring-1a2b3.web.app. */
export const LINK_HOST = resolveLinkHost(process.env.EXPO_PUBLIC_LINK_HOST, process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID);

/** The TestFlight public link testers install from, e.g. https://testflight.apple.com/join/AbCdEf12. */
export const TESTFLIGHT_URL = (process.env.EXPO_PUBLIC_TESTFLIGHT_URL ?? '').trim() || null;

/** Where people write to the Wellspring team about a problem or a report, e.g. help@example.com. */
export const SUPPORT_EMAIL = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL ?? '').trim() || null;

/** The text a member sends to invite someone to a group. */
export function groupInviteMessage(groupName: string, code: string): string {
  return inviteMessage(`Join ${groupName} on Wellspring and read the Bible with us.`, 'group', code);
}

function inviteMessage(opening: string, kind: 'group' | 'friend', code: string): string {
  const lines = [opening];
  if (LINK_HOST) lines.push(inviteLink(kind, code, LINK_HOST));
  lines.push(`${kind === 'group' ? 'Group' : 'Friend'} code: ${code}`);
  if (TESTFLIGHT_URL && !LINK_HOST) lines.push(`Get the app: ${TESTFLIGHT_URL}`);
  return lines.join('\n');
}

export function friendInviteMessage(code: string): string {
  return inviteMessage('Add me as a friend on Wellspring.', 'friend', code);
}

/** Share Wellspring on your profile: an invitation to the app that also adds you as a friend. */
export function appInviteMessage(code: string): string {
  return inviteMessage('Read the Bible with me on Wellspring.', 'friend', code);
}
