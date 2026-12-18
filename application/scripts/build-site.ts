// Builds Wellspring's website into build/site for Firebase Hosting: the support page (home), the
// Terms of Use and Privacy Policy (from src/legal.ts, the same text the app shows), and the page
// invite links open when the app isn't installed. Colors and sizes come from src/theme.ts.
//
//   node scripts/build-site.ts            (also runs before `firebase deploy --only hosting`)
//
// Reads EXPO_PUBLIC_SUPPORT_EMAIL (required), EXPO_PUBLIC_APP_STORE_URL and
// EXPO_PUBLIC_TESTFLIGHT_URL from the environment, then from application/.env.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_ALPHABET, CODE_LENGTH, LINK_SCHEME } from '../src/domain/codes.ts';
import { privacyPolicy, termsOfUse, type LegalDoc } from '../src/legal.ts';
import { glows, palette, radius, space, typography } from '../src/theme.ts';

export type SiteSettings = { supportEmail: string; appStoreUrl: string | null; testflightUrl: string | null };

const appDir = fileURLToPath(new URL('..', import.meta.url));

const TAGLINE = 'Read the Bible each day with the people you care about, and see each other’s progress as it happens.';

const esc = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Settings from the environment, falling back to application/.env. */
export function readSettings(env: Record<string, string | undefined> = process.env, envFile = join(appDir, '.env')): SiteSettings {
  const fromFile: Record<string, string> = {};
  if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, 'utf8').split('\n')) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (match) fromFile[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  const value = (key: string) => (env[key] ?? fromFile[key] ?? '').trim() || null;
  const supportEmail = value('EXPO_PUBLIC_SUPPORT_EMAIL');
  if (!supportEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    throw new Error('Set EXPO_PUBLIC_SUPPORT_EMAIL in application/.env: the support page and policies list it.');
  }
  return { supportEmail, appStoreUrl: value('EXPO_PUBLIC_APP_STORE_URL'), testflightUrl: value('EXPO_PUBLIC_TESTFLIGHT_URL') };
}

const px = (n: number) => `${n}px`;

const css = `
* { box-sizing: border-box; }
html { background: ${palette.background}; }
body {
  margin: 0; min-height: 100vh; color: ${palette.textPrimary};
  background: ${glows.page}, ${palette.background}; background-attachment: fixed;
  font-family: "Figtree", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: ${px(typography.body.fontSize)}; line-height: ${px(typography.body.lineHeight)};
}
main { max-width: 640px; margin: 0 auto; padding: ${px(space.xxl)} ${px(space.xl)} ${px(space.xxl * 2)}; }
header { display: flex; align-items: center; gap: ${px(space.md)}; margin-bottom: ${px(space.xl)}; }
header img { width: 44px; height: 44px; border-radius: ${px(radius.control)}; }
.wordmark { font-family: "Newsreader", Georgia, serif; font-style: italic; font-size: ${px(typography.wordmark.fontSize)}; color: ${palette.textPrimary}; text-decoration: none; }
h1, h2 { font-family: "Newsreader", Georgia, serif; font-weight: 600; letter-spacing: -0.01em; margin: 0; }
h1 { font-size: ${px(typography.title.fontSize)}; line-height: ${px(typography.title.lineHeight)}; }
h2 { font-size: ${px(typography.heading.fontSize)}; line-height: ${px(typography.heading.lineHeight)}; margin-top: ${px(space.xl)}; }
p, ul { margin: ${px(space.sm)} 0 0; }
ul { padding-left: ${px(space.xl)}; }
li + li { margin-top: ${px(space.xs)}; }
a { color: ${palette.accent}; font-weight: 600; }
.quiet { color: ${palette.textSecondary}; font-size: ${px(typography.caption.fontSize)}; line-height: ${px(typography.caption.lineHeight)}; }
.card { background: ${palette.card}; border: 1px solid ${palette.border}; border-radius: ${px(radius.card)}; padding: ${px(space.xl)}; margin-top: ${px(space.xl)}; }
.button {
  display: block; text-align: center; text-decoration: none; margin-top: ${px(space.md)};
  padding: ${px(space.md)} ${px(space.lg)}; border-radius: ${px(radius.control)};
  background: ${palette.accent}; color: ${palette.onAccent};
}
.button.secondary { background: ${palette.surface}; color: ${palette.accent}; border: 1px solid ${palette.border}; }
.code { font-size: ${px(typography.code.fontSize)}; letter-spacing: ${px(typography.code.letterSpacing)}; font-weight: 600; text-align: center; margin-top: ${px(space.md)}; }
footer { margin-top: ${px(space.xxl)}; display: flex; gap: ${px(space.lg)}; flex-wrap: wrap; }
[hidden] { display: none !important; }
`;

function page(title: string, body: string, settings: SiteSettings): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(TAGLINE)}">
<link rel="icon" href="/icon.png">
<link rel="apple-touch-icon" href="/icon.png">
<style>${css}</style>
</head>
<body>
<main>
<header><img src="/icon.png" alt=""><a class="wordmark" href="/">Wellspring</a></header>
${body}
<footer class="quiet">
<a href="/">Help</a>
<a href="/terms">Terms of Use</a>
<a href="/privacy">Privacy Policy</a>
<a href="mailto:${esc(settings.supportEmail)}">${esc(settings.supportEmail)}</a>
</footer>
</main>
</body>
</html>
`;
}

/** The App Store link, or the TestFlight one before release, as a button; nothing if neither is set. */
function getAppLink(settings: SiteSettings, kind: 'primary' | 'secondary' = 'primary'): string {
  const url = settings.appStoreUrl ?? settings.testflightUrl;
  if (!url) return '';
  const label = settings.appStoreUrl ? 'Get Wellspring on the App Store' : 'Get Wellspring on TestFlight';
  return `<a class="button${kind === 'secondary' ? ' secondary' : ''}" href="${esc(url)}">${label}</a>`;
}

function homePage(settings: SiteSettings): string {
  const mail = `<a href="mailto:${esc(settings.supportEmail)}">${esc(settings.supportEmail)}</a>`;
  return page(
    'Wellspring',
    `<h1>Read the Bible together</h1>
<p>${esc(TAGLINE)}</p>
${getAppLink(settings)}
<section class="card">
<h2 style="margin-top:0">Help</h2>
<p>Write to ${mail} with a question, a problem, or a report about a post or a person.</p>
<h2>Report a post or a person</h2>
<p>In the app, long-press a chat message or a comment, tap a prayer request, or tap ••• on a quiet time or a profile, then choose Report. The Wellspring team reviews reports within 24 hours and removes posts and people that break the <a href="/terms">Terms of Use</a>.</p>
<h2>Block someone</h2>
<p>Choose Block from the same menu or from their profile. You won’t see their posts, and you won’t be friends. Settings &gt; Blocked people lists everyone you’ve blocked, with Unblock.</p>
<h2>Delete your account</h2>
<p>Settings &gt; Delete account removes your data. The <a href="/privacy">Privacy Policy</a> lists what goes and what stays.</p>
</section>`,
    settings,
  );
}

function legalPage(doc: LegalDoc, settings: SiteSettings): string {
  const sections = doc.sections
    .map(
      (section) =>
        `<h2>${esc(section.heading)}</h2>\n` +
        section.blocks
          .map((block) => (typeof block === 'string' ? `<p>${esc(block)}</p>` : `<ul>${block.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`))
          .join('\n'),
    )
    .join('\n');
  const body = `<h1>${esc(doc.title)}</h1>\n<p class="quiet">Updated ${esc(doc.updated)}</p>\n<p>${esc(doc.intro)}</p>\n${sections}`;
  return page(`${doc.title} · Wellspring`, body, settings);
}

/** Where /join/CODE and /friend/CODE land when the app isn't there to open them. */
function invitePage(settings: SiteSettings): string {
  const script = `
(function () {
  var parts = location.pathname.split('/').filter(Boolean);
  var kind = parts[0] === 'friend' ? 'friend' : 'join';
  var code = (parts[1] || '').toUpperCase().replace(/[\\s-]/g, '');
  var alphabet = ${JSON.stringify(CODE_ALPHABET)};
  var valid = parts.length === 2 && (parts[0] === 'join' || parts[0] === 'friend') && code.length === ${CODE_LENGTH} && code.split('').every(function (ch) { return alphabet.indexOf(ch) >= 0; });
  if (!valid) { document.getElementById('invite').hidden = true; document.getElementById('missing').hidden = false; return; }
  document.getElementById('title').textContent = kind === 'friend' ? 'You’re invited to be friends' : 'You’re invited to a group';
  document.getElementById('what').textContent = kind === 'friend' ? 'Friend code' : 'Group code';
  document.getElementById('code').textContent = code;
  document.getElementById('open').href = ${JSON.stringify(LINK_SCHEME)} + '://' + kind + '/' + code;
})();`;
  return page(
    'You’re invited · Wellspring',
    `<section id="invite">
<h1 id="title">You’re invited</h1>
<p>${esc(TAGLINE)}</p>
<div class="card">
<p class="quiet" id="what" style="text-align:center;margin:0">Code</p>
<p class="code" id="code"></p>
<a class="button" id="open" href="/">Open in Wellspring</a>
${getAppLink(settings, 'secondary')}
<p class="quiet">Don’t have Wellspring yet? Install it, then open this link again, or enter the code in the app.</p>
</div>
</section>
<section id="missing" hidden>
<h1>That invite link isn’t complete</h1>
<p>Ask for the link again, or enter the code in the app.</p>
</section>
<script>${script}</script>`,
    settings,
  );
}

function notFoundPage(settings: SiteSettings): string {
  return page('Not found · Wellspring', `<h1>This page doesn’t exist</h1>\n<p><a href="/">Go to Wellspring’s home page</a></p>`, settings);
}

/** Writes the site into `outDir`, replacing what was there. */
export function buildSite(outDir: string, settings: SiteSettings): string[] {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const pages: Record<string, string> = {
    'index.html': homePage(settings),
    'terms.html': legalPage(termsOfUse(settings.supportEmail), settings),
    'privacy.html': legalPage(privacyPolicy(settings.supportEmail), settings),
    'join.html': invitePage(settings),
    '404.html': notFoundPage(settings),
  };
  for (const [name, html] of Object.entries(pages)) writeFileSync(join(outDir, name), html);
  copyFileSync(join(appDir, 'assets', 'site-icon.png'), join(outDir, 'icon.png'));
  // Use the same app identity as prebuild, without exposing any invite codes.
  const { expo: { ios } } = JSON.parse(readFileSync(join(appDir, 'app.json'), 'utf8'));
  const association = { applinks: { apps: [], details: [{ appID: `${ios.appleTeamId}.${ios.bundleIdentifier}`, paths: ['/join/*', '/friend/*'] }] } };
  mkdirSync(join(outDir, '.well-known'));
  writeFileSync(join(outDir, '.well-known', 'apple-app-site-association'), JSON.stringify(association, null, 2) + '\n');
  return [...Object.keys(pages), 'icon.png', '.well-known/apple-app-site-association'];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const outDir = join(appDir, 'build', 'site');
  const files = buildSite(outDir, readSettings());
  console.log(`Built ${files.length} files in build/site`);
}
