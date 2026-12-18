// Small settings kept on the phone: the weekly recap notification, the selfie after each photo,
// and the Bible translation you read in.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SCRIPTURE_EDITIONS, type ScriptureEdition } from './scripture.ts';

export type Prefs = {
  weeklyRecap: boolean;
  /** The front camera takes a selfie right after each photo. Archived: see src/features.ts. */
  selfie: boolean;
  /** The translation the Bible reader opens in. */
  translation: ScriptureEdition;
};

const KEY = 'lamplight.prefs';
// The recap starts off: turning it on is what asks for permission to notify.
const DEFAULTS: Prefs = { weeklyRecap: false, selfie: false, translation: 'webp' };

let current: Prefs = DEFAULTS;
let loaded = false;
const listeners = new Set<(p: Prefs) => void>();

async function load(): Promise<Prefs> {
  if (loaded) return current;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    current = {
      weeklyRecap: parsed.weeklyRecap ?? DEFAULTS.weeklyRecap,
      selfie: parsed.selfie ?? DEFAULTS.selfie,
      translation: parsed.translation && parsed.translation in SCRIPTURE_EDITIONS ? parsed.translation : DEFAULTS.translation,
    };
  } catch {
    current = DEFAULTS;
  }
  loaded = true;
  listeners.forEach((l) => l(current));
  return current;
}

export async function loadPrefs(): Promise<Prefs> {
  return load();
}

export async function savePrefs(changes: Partial<Prefs>): Promise<void> {
  current = { ...(await load()), ...changes };
  listeners.forEach((l) => l(current));
  await AsyncStorage.setItem(KEY, JSON.stringify(current));
}

export function usePrefs(): Prefs {
  const [prefs, setPrefs] = useState(current);
  useEffect(() => {
    listeners.add(setPrefs);
    load().catch(() => undefined);
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);
  return prefs;
}
