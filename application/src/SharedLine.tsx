import { useReady } from './session.tsx';
import { space } from './theme.ts';
import { T } from './ui.tsx';

/** Under the Log button: who sees it. Nothing to say until you're in a group. */
export function SharedLine() {
  const { groups } = useReady();
  if (groups.length === 0) return null;
  return <T variant="caption" color="textSecondary" align="center" style={{ marginTop: space.sm }}>Shared with all your groups</T>;
}
