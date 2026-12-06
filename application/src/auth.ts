// Sign in with Apple, signing out, and deleting an account.
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import {
  OAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  signInWithCredential,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { deleteMyData } from './backend/account.ts';
import { firebase } from './firebase.ts';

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

export async function signOut(): Promise<void> {
  await firebaseSignOut(firebase().auth);
}

// Apple asks apps that use Sign in with Apple to revoke the person's token when they delete
// their account. Firebase's iOS SDK does this with the authorization code; this is the same call.
async function revokeAppleToken(user: User, authorizationCode: string | null) {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  if (!authorizationCode || !apiKey) return;
  try {
    const idToken = await user.getIdToken();
    await fetch(`https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId: 'apple.com', tokenType: 'CODE', token: authorizationCode, idToken }),
    });
  } catch {
    // The account is still deleted; Apple drops the link on its side when the token expires.
  }
}

/**
 * Deletes the signed-in person's data and account. Apple's sheet shows once more first,
 * because Firebase only deletes an account after a fresh sign-in.
 */
export async function deleteAccount(): Promise<void> {
  const { auth, db } = firebase();
  const user = auth.currentUser;
  if (!user) return;
  const { credential, authorizationCode } = await appleCredential();
  await reauthenticateWithCredential(user, credential);
  await deleteMyData(db, user.uid);
  await revokeAppleToken(user, authorizationCode);
  await deleteUser(user);
}
