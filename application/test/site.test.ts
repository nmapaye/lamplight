// The Terms of Use and Privacy Policy, and the website built from them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { buildSite, readSettings, type SiteSettings } from '../scripts/build-site.ts';
import { MINIMUM_AGE, privacyPolicy, termsOfUse } from '../src/legal.ts';

const settings: SiteSettings = { supportEmail: 'help@example.com', appStoreUrl: null, testflightUrl: null };
const text = (doc: ReturnType<typeof termsOfUse>) => JSON.stringify(doc);

test('the terms say there is no tolerance for objectionable content, give an age and a contact', () => {
  const terms = text(termsOfUse('help@example.com'));
  assert.match(terms, /no tolerance for objectionable content or abusive users/);
  assert.match(terms, /within 24 hours/);
  assert.match(terms, new RegExp(`at least ${MINIMUM_AGE}`));
  assert.match(terms, /help@example\.com/);
  assert.match(terms, /between you and Wellspring, not Apple/);
  assert.match(text(termsOfUse(null)), /support link on Wellspring’s App Store page/);
});

test('the privacy policy covers what is kept, who sees it and how to delete it', () => {
  const policy = text(privacyPolicy('help@example.com'));
  for (const phrase of ['no tracking', 'Sign in with Apple', 'Google Firebase', 'Delete account', 'Reports stay', `under ${MINIMUM_AGE}`, 'help@example.com', 'for 7 days after you post them', 'iPhone backups include them']) {
    assert.ok(policy.includes(phrase), phrase);
  }
});

test('the policy distinguishes access expiry, cleanup, earlier test photos and Apple revocation', () => {
  const policy = text(privacyPolicy('help@example.com'));
  assert.match(policy, /new quiet-time photos.*for 7 days/);
  assert.match(policy, /server then blocks new requests/);
  assert.match(policy, /earlier test versions.*beyond 7 days/);
  assert.match(policy, /after the last photo in an entry expires/i);
  assert.match(policy, /tries to save your quiet-time photos/);
  assert.match(policy, /tries to revoke its access/);
  assert.match(policy, /Your Apple Account is unchanged/);
});

test('the site builds every page with the support address and policies', () => {
  const out = mkdtempSync(join(tmpdir(), 'site-'));
  const files = buildSite(out, settings);
  assert.deepEqual(files.sort(), ['.well-known/apple-app-site-association', '404.html', 'icon.png', 'index.html', 'join.html', 'privacy.html', 'terms.html']);
  const read = (name: string) => readFileSync(join(out, name), 'utf8');
  assert.match(read('index.html'), /mailto:help@example\.com/);
  assert.match(read('index.html'), /Report a post or a person/);
  assert.match(read('terms.html'), /no tolerance for objectionable content/);
  assert.match(read('privacy.html'), /<h1>Privacy Policy<\/h1>/);
  assert.match(read('privacy.html'), /If that step fails, your Wellspring account can still be deleted/);
  assert.match(read('privacy.html'), /Copies can remain longer/);
  assert.match(read('privacy.html'), /pinned groups list.*saves them with your account/);
  assert.match(read('privacy.html'), /the requests you mark with “Praying”/);
  assert.match(read('privacy.html'), /Bible translation choice stay on your iPhone/);
  assert.match(read('privacy.html'), /a report identifying both accounts/);
  assert.match(read('privacy.html'), /A report keeps both account identifiers/);
  assert.match(read('privacy.html'), /can reveal your religious beliefs/);
  assert.match(read('privacy.html'), /keeps IP logs for a few weeks/);
  assert.match(read('privacy.html'), /up to 180 days to remove other sign-in data/);
  assert.doesNotMatch(read('privacy.html'), /your app settings stay on your iPhone/);
  assert.match(read('privacy.html'), /earlier test versions.*beyond 7 days/);
  assert.doesNotMatch(read('privacy.html'), /ends Wellspring’s access|stay on Wellspring’s servers for 7 days/);
  assert.match(read('join.html'), /lamplight/);
  const config = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo.ios;
  assert.deepEqual(JSON.parse(read('.well-known/apple-app-site-association')), {
    applinks: { apps: [], details: [{ appID: `${config.appleTeamId}.${config.bundleIdentifier}`, paths: ['/join/*', '/friend/*'] }] },
  });
  const hosting = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8')).hosting;
  assert.ok(!hosting.ignore.includes('**/.*'));
  assert.deepEqual(hosting.headers[0], {
    source: '/.well-known/apple-app-site-association', headers: [{ key: 'Content-Type', value: 'application/json' }],
  });
  for (const name of files.filter((f) => f.endsWith('.html'))) {
    assert.doesNotMatch(read(name), /undefined|\bnull\b|\[object/, name);
  }
  // No store link until one is set.
  assert.doesNotMatch(read('index.html'), /App Store<\/a>|TestFlight<\/a>/);
  buildSite(out, { ...settings, appStoreUrl: 'https://apps.apple.com/app/id123' });
  assert.match(read('index.html'), /href="https:\/\/apps\.apple\.com\/app\/id123">Get Wellspring on the App Store/);
  assert.match(read('join.html'), /class="button secondary" href="https:\/\/apps\.apple\.com\/app\/id123"/);
});

test('the web fallback keeps the exact invite and rejects malformed paths', () => {
  const out = mkdtempSync(join(tmpdir(), 'site-invite-'));
  buildSite(out, { ...settings, testflightUrl: 'https://testflight.apple.com/join/Example' });
  const page = readFileSync(join(out, 'join.html'), 'utf8');
  assert.match(page, /Get Wellspring on TestFlight/);
  // Only execute the single inline script emitted by our own page template.
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1);
  const script = scripts[0][1];
  const run = (pathname: string) => {
    const elements = Object.fromEntries(['invite', 'missing', 'title', 'what', 'code', 'open'].map((id) => [id, { hidden: id === 'missing', textContent: '', href: '' }]));
    runInNewContext(script, { location: { pathname }, document: { getElementById: (id: string) => elements[id] } });
    return elements;
  };
  for (const kind of ['join', 'friend']) {
    const elements = run(`/${kind}/abc234`);
    assert.equal(elements.code.textContent, 'ABC234');
    assert.equal(elements.open.href, `lamplight://${kind}/ABC234`);
    assert.equal(elements.missing.hidden, true);
  }
  assert.equal(run('/join/ABC234/extra').invite.hidden, true);
  assert.equal(run('/friend/000000').missing.hidden, false);
});

test('site settings come from the environment, then .env, and need a support address', () => {
  const dir = mkdtempSync(join(tmpdir(), 'env-'));
  const envFile = join(dir, '.env');
  writeFileSync(envFile, 'EXPO_PUBLIC_SUPPORT_EMAIL="file@example.com"\nEXPO_PUBLIC_APP_STORE_URL=\n');
  assert.equal(readSettings({}, envFile).supportEmail, 'file@example.com');
  assert.equal(readSettings({}, envFile).appStoreUrl, null);
  assert.equal(readSettings({ EXPO_PUBLIC_SUPPORT_EMAIL: 'env@example.com' }, envFile).supportEmail, 'env@example.com');
  assert.throws(() => readSettings({}, join(dir, 'missing.env')), /EXPO_PUBLIC_SUPPORT_EMAIL/);
  assert.throws(() => readSettings({ EXPO_PUBLIC_SUPPORT_EMAIL: 'not an email' }, join(dir, 'missing.env')), /EXPO_PUBLIC_SUPPORT_EMAIL/);
});

test('the app declares account data, the social graph, reading activity and sign-in security data', () => {
  const config = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8'));
  const privacy = config.expo.ios.privacyManifests;
  assert.equal(privacy.NSPrivacyTracking, false);
  assert.deepEqual(privacy.NSPrivacyTrackingDomains, []);
  const fields = privacy.NSPrivacyCollectedDataTypes;
  const names = [
    'Name', 'UserID', 'PhotosorVideos', 'EmailsOrTextMessages', 'OtherUserContent',
    'Contacts', 'ProductInteraction', 'SensitiveInfo', 'OtherDataTypes',
  ];
  assert.equal(fields.length, names.length);
  for (const name of names) {
    assert.ok(fields.some((row: { NSPrivacyCollectedDataType: string }) =>
      row.NSPrivacyCollectedDataType === 'NSPrivacyCollectedDataType' + name), name);
  }
  for (const row of fields) {
    assert.equal(row.NSPrivacyCollectedDataTypeLinked, true);
    assert.equal(row.NSPrivacyCollectedDataTypeTracking, false);
    assert.deepEqual(row.NSPrivacyCollectedDataTypePurposes, ['NSPrivacyCollectedDataTypePurposeAppFunctionality']);
  }
});
