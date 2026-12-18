// Checks the settings a TestFlight build depends on, so a mismatch fails here instead of in Xcode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const app = JSON.parse(read('app.json')).expo;
const pluginNames: string[] = app.plugins.map((p: string | [string, unknown]) => (Array.isArray(p) ? p[0] : p));

test('bundle id, team and build number are set for TestFlight', () => {
  assert.equal(app.ios.bundleIdentifier, 'com.nmapaye.lamplight');
  assert.equal(app.ios.appleTeamId, '72DC9RVDYJ');
  assert.match(app.ios.buildNumber, /^\d+$/);
  assert.equal(app.ios.infoPlist.ITSAppUsesNonExemptEncryption, false);
  assert.equal(app.ios.usesAppleSignIn, true);
  assert.match(read('signing/ExportOptions-AppStoreConnect.plist'), /<string>72DC9RVDYJ<\/string>/);
});

test('the app, the sync code and the widget share one app group', () => {
  const group = 'group.com.nmapaye.lamplight';
  assert.deepEqual(app.ios.entitlements['com.apple.security.application-groups'], [group]);
  assert.match(read('src/sync.ts'), new RegExp(`APP_GROUP = '${group.replace(/\./g, '\\.')}'`));
  assert.match(read('targets/widget/Snapshot.swift'), new RegExp(`appGroup = "${group.replace(/\./g, '\\.')}"`));
});

test('the push entitlement is stripped: reminders are local only', () => {
  const strip = pluginNames.indexOf('./plugins/withoutPushEntitlement.js');
  const notifications = pluginNames.indexOf('expo-notifications');
  assert.ok(strip >= 0 && strip < notifications, 'withoutPushEntitlement must come before expo-notifications');
  assert.ok(pluginNames.includes('@bacons/apple-targets'));
});

test('the privacy manifest lists what the app keeps and why it reads defaults', () => {
  const manifest = app.ios.privacyManifests;
  assert.equal(manifest.NSPrivacyTracking, false);
  const collected = manifest.NSPrivacyCollectedDataTypes.map((t: { NSPrivacyCollectedDataType: string }) => t.NSPrivacyCollectedDataType);
  for (const kind of ['Name', 'UserID', 'PhotosorVideos', 'EmailsOrTextMessages', 'OtherUserContent']) {
    assert.ok(collected.includes(`NSPrivacyCollectedDataType${kind}`), kind);
  }
  const defaults = manifest.NSPrivacyAccessedAPITypes.find(
    (t: { NSPrivacyAccessedAPIType: string }) => t.NSPrivacyAccessedAPIType === 'NSPrivacyAccessedAPICategoryUserDefaults',
  );
  assert.ok(defaults.NSPrivacyAccessedAPITypeReasons.includes('1C8F.1'), 'app group defaults need 1C8F.1');
});

test('the deep-link scheme matches the invite links', () => {
  assert.equal(app.scheme, 'lamplight');
  assert.match(read('src/domain/codes.ts'), /LINK_SCHEME = 'lamplight'/);
});
