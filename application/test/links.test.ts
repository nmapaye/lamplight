import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { resolveLinkHost } from '../link-host.cjs';
import { parseInvite } from '../src/domain/codes.ts';

test('the Firebase Hosting default and an explicit hostname resolve consistently', () => {
  assert.equal(resolveLinkHost(undefined, 'wellspring'), 'wellspring.web.app');
  assert.equal(resolveLinkHost(' INVITE.example.com ', 'wellspring'), 'invite.example.com');
  assert.equal(resolveLinkHost('https://invite.example.com/join', 'wellspring'), null);
  assert.equal(resolveLinkHost(undefined, 'demo-wellspring'), null);
  assert.equal(resolveLinkHost(), null);
});

test('group, friend and profile share messages have a clickable HTTPS link and a manual code', async () => {
  const keys = ['EXPO_PUBLIC_LINK_HOST', 'EXPO_PUBLIC_FIREBASE_PROJECT_ID', 'EXPO_PUBLIC_TESTFLIGHT_URL'] as const;
  const before = keys.map((key) => process.env[key]);
  try {
    delete process.env.EXPO_PUBLIC_LINK_HOST;
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'wellspring';
    delete process.env.EXPO_PUBLIC_TESTFLIGHT_URL;
    const config = createRequire(import.meta.url)('../app.config.js')({ config: { ios: { bundleIdentifier: 'com.nmapaye.lamplight' } } });
    assert.deepEqual(config.ios.associatedDomains, ['applinks:wellspring.web.app']);
    assert.equal(config.ios.bundleIdentifier, 'com.nmapaye.lamplight');
    const links: typeof import('../src/links.ts') = await import(new URL('../src/links.ts?configured', import.meta.url).href);
    const group = links.groupInviteMessage('Bible readers', 'ABC234');
    const friend = links.friendInviteMessage('XYZ789');
    const profile = links.appInviteMessage('XYZ789');
    assert.equal(group, 'Join Bible readers on Wellspring and read the Bible with us.\nhttps://wellspring.web.app/join/ABC234\nGroup code: ABC234');
    for (const message of [friend, profile]) {
      assert.match(message, /https:\/\/wellspring\.web\.app\/friend\/XYZ789\nFriend code: XYZ789$/);
      assert.doesNotMatch(message, /lamplight:\/\//);
    }
    assert.deepEqual(parseInvite(group), { kind: null, code: 'ABC234' });
    delete process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
    process.env.EXPO_PUBLIC_TESTFLIGHT_URL = 'https://testflight.apple.com/join/Example';
    const local: typeof links = await import(new URL('../src/links.ts?unconfigured', import.meta.url).href);
    assert.equal(local.groupInviteMessage('Bible readers', 'ABC234'), 'Join Bible readers on Wellspring and read the Bible with us.\nGroup code: ABC234\nGet the app: https://testflight.apple.com/join/Example');
  } finally {
    keys.forEach((key, i) => {
      if (before[i] === undefined) delete process.env[key];
      else process.env[key] = before[i];
    });
  }
});
