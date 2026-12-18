// Runs a button's action, shows a busy state, and turns failures into a plain alert.
import { Alert } from 'react-native';
import { AppError } from './backend/types.ts';
import { wasCancelled } from './auth.ts';

export function messageFor(e: unknown): string {
  if (e instanceof AppError) return e.message;
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code: unknown }).code) : '';
  if (code.includes('unavailable') || code.includes('network')) return 'Wellspring needs a connection for that. Try again once you’re online.';
  if (code.includes('permission-denied')) return 'That change wasn’t allowed. Pull to refresh and try again.';
  return 'Something went wrong. Try again in a moment.';
}

export async function act<T>(fn: () => Promise<T>, setBusy?: (b: boolean) => void): Promise<T | undefined> {
  setBusy?.(true);
  try {
    return await fn();
  } catch (e) {
    if (!wasCancelled(e)) Alert.alert('Couldn’t finish that', messageFor(e));
    return undefined;
  } finally {
    setBusy?.(false);
  }
}

export function confirm(title: string, message: string, action: string, onYes: () => void, destructive = true) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onYes },
  ]);
}
