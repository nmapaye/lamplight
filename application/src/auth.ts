// Sign in with Apple, signing out, and deleting an account.
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import {
  OAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  signInAnonymously,
  signInWithCredential,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { deleteMyData } from './backend/account.ts';
import { removeAllFromPhone } from './phonePhotos.ts';
import { firebase, isLocalSandbox } from './firebase.ts';

type AppleResult = { user: User; suggestedName: string | null; authorizationCode: string | null };

async function appleCredential() {
  const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const apple = await AppleAuthentication.signInAsync({
    requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
    nonce: hashedNonce,
  });
  if (!apple.identityToken) throw new Error('Apple did not return a sign-in token. Try again.');
  const credential = new OAuthProvider('apple.com').credential({ idToken: apple.identityToken, rawNonce });
  const suggestedName = apple.fullName
    ? AppleAuthentication.formatFullName(apple.fullName, 'default').trim() || null
    : null;
  return { credential, suggestedName, authorizationCode: apple.authorizationCode };
}

/** True when the person closed Apple's sheet; the screen then stays as it was. */
export function wasCancelled(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && (e as { code: string }).code === 'ERR_REQUEST_CANCELED';
}

export async function signInWithApple(): Promise<AppleResult> {
  const { auth } = firebase();
  const { credential, suggestedName, authorizationCode } = await appleCredential();
  const result = await signInWithCredential(auth, credential);
  return { user: result.user, suggestedName, authorizationCode };
}

/**
 * A new throwaway account on the local emulator, for trying the app in the Simulator without
 * an Apple ID. Refused outside a development build pointed at the emulator.
 */
export async function signInForTesting(): Promise<User> {
  if (!isLocalSandbox) throw new Error('Test sign-in only works against the local emulator.');
  return (await signInAnonymously(firebase().auth)).user;
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(firebase().auth);
}

/**
 * Apple asks apps that use Sign in with Apple to revoke the person's token when they delete their
 * account. This is the call Firebase's iOS SDK makes with the authorization code, bundle id header
 * included; the JavaScript SDK only takes access tokens. Returns whether it worked. A failure
 * doesn't stop the deletion.
 */
async function revokeAppleToken(user: User, authorizationCode: string | null): Promise<boolean> {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  if (!authorizationCode || !apiKey) return false;
  try {
    const idToken = await user.getIdToken();
    const response = await fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Ios-Bundle-Identifier': Constants.expoConfig?.ios?.bundleIdentifier ?? '',
      },
      body: JSON.stringify({ providerId: 'apple.com', tokenType: 'CODE', token: authorizationCode, idToken }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

let deleting = false;
const deletingListeners = new Set<(on: boolean) => void>();

function setDeleting(on: boolean) {
  deleting = on;
  deletingListeners.forEach((listener) => listener(on));
}

/** Follows whether an account deletion is under way, so the app can wait instead of showing setup. */
export function onDeleting(listener: (on: boolean) => void): () => void {
  deletingListeners.add(listener);
  listener(deleting);
  return () => deletingListeners.delete(listener);
}

/**
 * Deletes the signed-in person's data, the photos kept on this phone, and the account. Apple's
 * sheet shows once more first, because Firebase only deletes an account after a fresh sign-in.
 * If the data is gone but the account can't be deleted, it signs out rather than leave a
 * half-deleted account signed in. Resolves to whether Apple's side was revoked too.
 *
 * A test person on the local emulator has no Apple ID, so there it goes straight to deleting.
 */
export async function deleteAccount(): Promise<{ appleRevoked: boolean }> {
  const { auth, db } = firebase();
  const user = auth.currentUser;
  if (!user) return { appleRevoked: true };
  const testPerson = isLocalSandbox && user.isAnonymous;
  let authorizationCode: string | null = null;
  if (!testPerson) {
    const apple = await appleCredential();
    await reauthenticateWithCredential(user, apple.credential);
    authorizationCode = apple.authorizationCode;
  }
  setDeleting(true);
  let dataDeleted = false;
  try {
    await deleteMyData(db, user.uid, () => removeAllFromPhone(user.uid));
    dataDeleted = true;
    const appleRevoked = testPerson || (await revokeAppleToken(user, authorizationCode));
    await deleteUser(user);
    return { appleRevoked };
  } catch (failure) {
    if (dataDeleted) await firebaseSignOut(auth).catch(() => undefined);
    throw failure;
  } finally {
    setDeleting(false);
  }
}
