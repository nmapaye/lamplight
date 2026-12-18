// Six-character codes for joining a group or adding a friend. The alphabet leaves out
// characters that read alike (0/O, 1/I/L) so a code can be read aloud or typed from a text.

export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 6;

export function generateCode(random: () => number = Math.random, length = CODE_LENGTH): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length) % CODE_ALPHABET.length];
  }
  return out;
}

/** Upper-cases and drops spaces and dashes, so "abc 234" reads as "ABC234". */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '');
}

export function isValidCode(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

export type InviteLink = { kind: 'group' | 'friend'; code: string };

export const LINK_SCHEME = 'lamplight';

/**
 * A link that opens Wellspring on the join or add-friend screen. With a web host (the project's
 * Firebase Hosting site), the link is https, so it works as a universal link when the app is
 * installed and as a page with the code and the TestFlight link when it isn't. The custom scheme is for internal routing and older links,
 * not shared messages.
 */
export function inviteLink(kind: InviteLink['kind'], code: string, host?: string | null): string {
  const path = `${kind === 'group' ? 'join' : 'friend'}/${code}`;
  return host ? `https://${host}/${path}` : `${LINK_SCHEME}://${path}`;
}

/** Reads a pasted link (lamplight:// or https) or a bare code. A bare code is returned with kind `null`. */
export function parseInvite(input: string): { kind: InviteLink['kind'] | null; code: string } | null {
  const trimmed = input.trim();
  const link =
    /^lamplight:\/\/(join|friend)\/([A-Za-z0-9-]+)\/?$/i.exec(trimmed) ??
    /^\/?(join|friend)\/([A-Za-z0-9-]+)\/?(?:[?#].*)?$/i.exec(trimmed) ??
    /^https:\/\/[A-Za-z0-9.-]+\/(join|friend)\/([A-Za-z0-9-]+)\/?(?:[?#].*)?$/i.exec(trimmed);
  if (link) {
    const code = normalizeCode(link[2]);
    return isValidCode(code) ? { kind: link[1].toLowerCase() === 'join' ? 'group' : 'friend', code } : null;
  }
  // A pasted invite message: take the code after "code:".
  const labelled = /code:?\s*([A-Za-z0-9]{3}[\s-]?[A-Za-z0-9]{3})\b/i.exec(trimmed);
  const code = normalizeCode(labelled ? labelled[1] : trimmed);
  return isValidCode(code) ? { kind: null, code } : null;
}
