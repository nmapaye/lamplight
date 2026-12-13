import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import type { Firestore } from 'firebase/firestore';

const rulesPath = fileURLToPath(new URL('../../firebase/firestore.rules', import.meta.url));

/** Starts a rules test environment against the Firestore emulator started by `npm run test:emulator`. */
export async function startEnv(projectId: string, rules = readFileSync(rulesPath, 'utf8')): Promise<RulesTestEnvironment> {
  const hostPort = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
  const [host, port] = hostPort.split(':');
  return initializeTestEnvironment({
    projectId,
    firestore: { rules, host, port: Number(port) },
  });
}

export function dbFor(env: RulesTestEnvironment, uid: string): Firestore {
  return env.authenticatedContext(uid).firestore() as unknown as Firestore;
}

/** A deterministic random source, so generated codes repeat between runs. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}
