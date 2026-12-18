// Connects to the Firebase project named in application/.env (see docs/BACKEND.md).
// With no config the app opens a setup screen instead of crashing.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { connectAuthEmulator, getAuth, initializeAuth, type Auth, type Persistence } from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, type Firestore } from 'firebase/firestore';

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

/** Host of a local emulator to use instead of the real project, such as "192.168.1.20". */
const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;

export const isConfigured = Boolean(config.apiKey && config.projectId && config.appId);

/** A development build against the local emulators, where test sign-ins are allowed. */
export const isLocalSandbox = __DEV__ && Boolean(emulatorHost);

type Backend = { app: FirebaseApp; auth: Auth; db: Firestore };
let backend: Backend | null = null;

// Metro picks the React Native build of firebase/auth, which adds getReactNativePersistence.
// TypeScript reads the web typings, so it is looked up here instead of imported by name.
const getReactNativePersistence = (FirebaseAuth as unknown as {
  getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
}).getReactNativePersistence;

export function firebase(): Backend {
  if (backend) return backend;
  if (!isConfigured) throw new Error('Firebase is not configured. See docs/BACKEND.md.');
  const fresh = getApps().length === 0;
  const app = fresh ? initializeApp(config) : getApp();
  let auth: Auth;
  if (fresh && getReactNativePersistence) {
    auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } else {
    auth = getAuth(app);
  }
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  // Only a development build talks to the emulators, whatever .env says.
  if (isLocalSandbox && fresh) {
    connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, emulatorHost, 8080);
  }
  backend = { app, auth, db };
  return backend;
}
