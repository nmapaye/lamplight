// Stops a Release build made without the settings an App Store build needs: the Firebase
// project (without it the app opens on a setup screen) and the support address (without it
// Settings has no Contact us row, which App Review asks for). Run by the "Check release settings"
// build phase that plugins/withReleaseEnvCheck.js adds, and by `npm run check:release`.
// Reads the same files as Expo's bundler for a production build, then the environment.
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import { resolveLinkHost } from '../link-host.cjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const REQUIRED = {
  EXPO_PUBLIC_FIREBASE_API_KEY: 'Firebase API key',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'Firebase auth domain',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'Firebase project id',
  EXPO_PUBLIC_FIREBASE_APP_ID: 'Firebase app id',
  EXPO_PUBLIC_SUPPORT_EMAIL: 'support address for Settings > Contact us',
};

/**
 * The settings a production bundle gets. Earlier files win, as with Expo; the environment wins
 * over all of them.
 * @param {string} [dir]
 * @param {Record<string, string | undefined>} [environment]
 * @returns {Record<string, string>}
 */
export function releaseSettings(dir = root, environment = process.env) {
  /** @type {Record<string, string>} */
  const values = {};
  for (const name of ['.env.production.local', '.env.local', '.env.production', '.env']) {
    const file = join(dir, name);
    if (!existsSync(file)) continue;
    for (const [key, value] of Object.entries(parseEnv(readFileSync(file, 'utf8')))) {
      if (!(key in values)) values[key] = value ?? '';
    }
  }
  for (const key of [...Object.keys(REQUIRED), 'EXPO_PUBLIC_FIREBASE_EMULATOR_HOST', 'EXPO_PUBLIC_LINK_HOST']) {
    const value = environment[key];
    if (value !== undefined) values[key] = value;
  }
  return values;
}

/**
 * What's missing for a release build, as sentences; empty when it's ready.
 * @param {Record<string, string | undefined>} values
 * @returns {string[]}
 */
export function releaseProblems(values) {
  const problems = Object.entries(REQUIRED)
    .filter(([key]) => !values[key])
    .map(([key, what]) => `${key} is missing: the ${what}.`);
  if (values.EXPO_PUBLIC_SUPPORT_EMAIL && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.EXPO_PUBLIC_SUPPORT_EMAIL)) {
    problems.push('EXPO_PUBLIC_SUPPORT_EMAIL doesn’t look like an email address.');
  }
  // Firebase keeps ids starting with "demo-" for its emulators: there's no project behind one.
  if (values.EXPO_PUBLIC_FIREBASE_PROJECT_ID?.startsWith('demo-')) {
    problems.push('EXPO_PUBLIC_FIREBASE_PROJECT_ID is an emulator-only demo project. Use the real project’s settings.');
  }
  if (values.EXPO_PUBLIC_FIREBASE_PROJECT_ID && !values.EXPO_PUBLIC_FIREBASE_PROJECT_ID.startsWith('demo-') &&
      !resolveLinkHost(values.EXPO_PUBLIC_LINK_HOST, values.EXPO_PUBLIC_FIREBASE_PROJECT_ID)) {
    problems.push('EXPO_PUBLIC_LINK_HOST must be a bare HTTPS hostname, or leave it blank to use the Firebase Hosting project domain.');
  }
  return problems;
}

// Node resolves links in the script's own path, so the path it was run by is resolved too.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const values = releaseSettings();
  const problems = releaseProblems(values);
  if (values.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST) {
    console.log('warning: EXPO_PUBLIC_FIREBASE_EMULATOR_HOST is set. Release builds ignore it and use the real project.');
  }
  if (problems.length) {
    for (const p of problems) console.log(`error: ${p}`);
    console.log('error: Fill in application/.env (see .env.example and docs/BACKEND.md), then build again.');
    process.exit(1);
  }
  console.log('Release settings are complete.');
}
