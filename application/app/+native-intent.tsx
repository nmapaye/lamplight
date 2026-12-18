// Every link that opens the app passes through here before it opens a screen. An invite link
// that arrives before you're signed in and set up is kept until you are (src/invites.ts).
import { routeIncomingLink } from '../src/invites.ts';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    return routeIncomingLink(path);
  } catch {
    return path;
  }
}
