# Wellspring

Wellspring (formerly Lamplight) is a free iPhone app for reading the Bible together. Every app
feature is available without a subscription. Friends log a quiet time (QT) each day with photos,
what they read and what stood out to them, and choose which groups receive a copy.

- **Main**: this week as seven day rings, Sunday first (amber with that day's first photo inside
  once you've read, dashed for a day you missed, faded for days to come); up to three pinned groups (each with its
  streak of days everyone in it read, and a bar of how much of the group has read today, gold
  once everyone has, with a dot for whether you have) and an All groups list to pin from; your
  QT calendar; the Bible; and this month's insights. Until you're in a group, Main and People
  show a dashed card that opens Join a group or Create a group.
- **The camera** in the middle of the tab bar opens straight to the viewfinder: take several
  photos (or choose from the library), optionally with a selfie after each, then add the passage
  (Log needs at least one) and what stood out to you. If today already has an entry, you choose
  to add to it or replace it. Older entries without a passage can still be edited and unshared
  from the entry screen. Day rings reuse local photos without saving extra thumbnails.
  Friends see every entry. Choose groups under Share with. Both editors remember where you
  shared a saved entry. Turning a group off and confirming removes its copy and comments.
  New photo documents expire for readers after 7 days. Cleanup can happen later. Earlier
  inline photos remain readable until removed. Local photos stay on the phone when saved.
- **Groups** of any size, with the group's week and a monthly calendar (each day a ring of
  who read, dashed when nobody did; tap a day to see who did their QT on it), members outlined in gold once they've read
  today, stats since the group started (from the top of the page), a group history with reactions and threaded comments, a group chat with reading
  reminders, prayer requests, and Notes with this week's passage. Every group page has an Add
  member button: add friends straight in, or share an HTTPS invite link and its code.
- **Your profile**: your picture (outlined in gold once you've read today) with your leaf streak,
  your name, @username and favorite verse, Share and Edit profile, then lifetime numbers, how
  much of the Bible you've read, and an eight-week report. Your username is unique and separate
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
  Sunday recap of your week, the selfie toggle, the Bible translation, and your account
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
