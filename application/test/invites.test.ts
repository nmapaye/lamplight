// Invite links that arrive before you're ready are kept and open later (src/invites.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Node loads the package's browser build, which has no storage here: a Map stands in. The
// module under test reads these from the same object.
const stored = new Map<string, string>();
Object.assign(AsyncStorage, {
  getItem: async (k: string) => stored.get(k) ?? null,
  setItem: async (k: string, v: string) => void stored.set(k, v),
  removeItem: async (k: string) => void stored.delete(k),
});

type Invites = typeof import('../src/invites.ts');
// Each import is a fresh copy of the module, as after the app is closed and opened again.
let run = 0;
const launch = async (): Promise<Invites> => import(new URL(`../src/invites.ts?run=${(run += 1)}`, import.meta.url).href);

test('an invite that arrives before you are ready opens its screen once you are', async () => {
  const invites = await launch();
  assert.equal(invites.routeIncomingLink('lamplight://join/abc234'), null);
  invites.setInvitesReady(true);
  assert.equal(await invites.takePendingInvite(), '/join/ABC234');
  assert.equal(await invites.takePendingInvite(), null);
});

test('a kept invite survives the app closing, and https friend links are kept too', async () => {
  const first = await launch();
  assert.equal(first.routeIncomingLink('https://example.web.app/friend/xyz789?from=share'), null);
  await new Promise((resolve) => setImmediate(resolve));
  const second = await launch();
  assert.equal(await second.takePendingInvite(), '/friend/XYZ789');
  assert.equal(stored.size, 0);
});

test('links open straight away when you are ready, and other links always do', async () => {
  const invites = await launch();
  assert.equal(invites.routeIncomingLink('lamplight:///'), 'lamplight:///');
  assert.equal(invites.routeIncomingLink('ABC234'), 'ABC234');
  invites.setInvitesReady(true);
  assert.equal(invites.routeIncomingLink('lamplight://join/ABC234'), '/join/ABC234');
  assert.equal(invites.routeIncomingLink('https://example.web.app/friend/xyz789?from=share'), '/friend/XYZ789');
  assert.equal(invites.routeIncomingLink('/join/abc234'), '/join/ABC234');
  assert.equal(await invites.takePendingInvite(), null);
});
