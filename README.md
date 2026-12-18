# Wellspring

Wellspring is a free iPhone app for reading the Bible together. Every app
feature is available without a subscription. Friends log a quiet time (QT) each day with photos,
what they read and what stood out to them, shared with all their groups.

For the shared repository, branch rules, release hold and naming exceptions, see
[Wellspring's source of truth](SOURCE-OF-TRUTH.md).

- **Main**: the sprout swaying at the top, fading as the page scrolls over it; your streak, a book
  that opens the Bible, and your picture, which opens a menu with your profile, sharing and
  Settings. Then this week as seven day rings, Sunday first (amber with that day's first photo inside
  once you've read, dashed for a day you missed, faded for days to come); up to three pinned groups (each with its
  streak of days everyone in it read, and a bar of how much of the group has read today, gold
  once everyone has, with a dot for whether you have) and an All groups list to pin from; The
  Method, a guide to a quiet time that's still to come; and your QT calendar, with a line at your
  Day 1 and faint dots before it. Rings and bars animate once each time the app is opened, and
  again only when their value changes (`src/domain/shown.ts`). Until you're in a group, Main and People
  show a dashed card that opens Join a group or Create a group.
- **The camera** in the middle of the tab bar opens straight to the viewfinder: take several
  photos (or choose from the library), then add the passage
  (Log needs at least one) and what stood out to you. If today already has an entry, you choose
  to add to it or replace it. Only today can be logged, changed or taken back. Friends see every
  entry, and each one is shared with all your groups. An entry shows its photos, then the passage,
  then what stood out. Rings and lists show small copies of photos kept on the phone
  (`src/thumbs.ts`); full photos load when an entry is opened. The selfie after each photo is
  archived behind `selfieEnabled` in `src/features.ts`.
  New photo documents expire for readers after 7 days. Cleanup can happen later. Earlier
  inline photos remain readable until removed. Local photos stay on the phone when saved.
- **Groups** of any size, with the group's week and a monthly calendar (each day a ring of
  who read, dashed when nobody did; tap a day to see who did their QT on it), with a line where the
  group started and a dotted one where each member joined and counts from; members outlined in green
  once they've read today, and all in gold once everyone has; stats since the group started (from the top of the page), a group history with reactions and threaded comments, a group chat with reading
  reminders, prayer requests, and Notes with this week's passage. Every group page has an Add
  member button: add friends straight in, or share an HTTPS invite link and its code.
- **Your profile**: your picture (outlined in gold once you've read today) with your leaf streak,
  your name, the month you joined and @username, then lifetime numbers, this month's insights, an
  eight-week report (gold for a full week), how much of the Bible you've read, your calendar and
  your groups, and Share profile. The pencil opens Edit profile. Your username is unique and separate
  from your name; you choose it when you sign up and can change it in Edit profile. Until you
  add a photo, your picture is your initials on gray.
- **Goals, recaps and history** let groups set a weekly target and a friendly stake, share
  a recap, and look back through past check-ins.
- **Offline Bible** includes four public-domain editions in English, Spanish and French,
  with verse sharing and notes and highlights saved on your device.
- **People**: your profile, your groups, and friends you add by username or friend code,
  whether or not you share a group.
- **Activity**: recent check-ins from your groups and friends.
- **Reporting and blocking**: report someone else's message, prayer request, quiet time,
  comment or profile, and block a person from their profile or anything they posted. Blocked
  people's posts and requests are hidden, and they aren't told. Posts with strong profanity or
  slurs are refused, and the Terms of Use, agreed to at sign-in, don't allow objectionable
  content or abuse.
- **Settings**: a daily reminder at a time you pick (skipped on days you've already logged), a
  Sunday recap of your week, the Bible translation, and your account
  (with the month you joined), with the people you blocked; then Contact us, the Terms of Use and the Privacy Policy.
- **A website** on Firebase Hosting with a support page, the Terms and Privacy Policy, and the
  page invite links open when the app isn't installed. Installed apps open the corresponding
  group or friend invitation; the website keeps the code available for installation and retry.
- **Widgets** for the Home Screen and Lock Screen with your streak and your groups' progress.

## Layout

```
application/            Expo app (React Native, expo-router)
  app/                  screens
  src/theme.ts          colors, fonts, sizes and motion: the only place they're defined
  src/ui.tsx, src/progress.tsx, src/sheets.tsx
                        shared components (cards, buttons, avatars, day circles, sheets)
  src/safety.tsx        the report sheet and block actions every screen with others' posts uses
  src/legal.ts          the Terms of Use and Privacy Policy, shown in the app and on the website
  src/domain/           dates, streaks, codes, group rules, passages, reminders (pure, tested)
  src/backend/          Firestore reads and writes
  firebase/             data rules
  scripts/build-site.ts the website (npm run site), deployed with Firebase Hosting
  targets/widget/       SwiftUI widget
  test/                 unit tests; test/emulator runs against the Firestore emulator
docs/BACKEND.md         Firebase setup, the website, and acting on reports
docs/TESTFLIGHT.md      building and uploading
docs/APPSTORE.md        App Store submission: what App Review looks for, listing, review notes
```

## Checks

```sh
cd application
npm ci
npm run check           # types, lint, unit tests
npm run test:emulator   # data rules and 45-person flows; needs Java 21
```

CI runs all of these, bundles the iOS app, and compiles the native app and widget on macOS
on public default-branch pushes and on pull requests that change the app. The workflows use
standard GitHub-hosted Linux and macOS runners. Public pull requests also get dependency review.

The public-domain Bible text comes from eBible.org. To regenerate an edition after downloading
its verse-per-line archive, run `python3 application/scripts/import-scripture.py EDITION ARCHIVE.zip`.

| Edition | Archive and source |
| --- | --- |
| `webp` | [World English Bible](https://ebible.org/find/details.php?id=engwebp), `engwebp_vpl.zip` |
| `asv` | [American Standard Version](https://ebible.org/find/details.php?id=eng-asv), `eng-asv_vpl.zip` |
| `rv1909` | [Reina-Valera 1909](https://ebible.org/bible/details.php?id=spaRV1909), `spaRV1909_vpl.zip` |
| `lsg` | [Louis Segond 1910](https://ebible.org/find/details.php?id=fraLSG), `fraLSG_vpl.zip` |

Wellspring's original code is available under the [MIT license](LICENSE).
