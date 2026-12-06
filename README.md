# Lamplight

Lamplight is a free iPhone app for reading the Bible together. Every app feature is available
without a subscription. Friends check in each day with what they read, a thought and a photo
if they like, and their groups see it right away.

- **Today**: your check-in, your streak and this week, and each of your groups with who has
  read today.
- **Groups** of up to 12 people, with a week grid, reactions, threaded comments and a group
  chat with reading reminders.
  Every group page has an Add member area: add friends straight in, or share the invite code.
- **Goals, recaps and history** let groups set a weekly target and a friendly stake, share
  a recap, and look back through past check-ins.
- **Offline Bible** includes four public-domain editions in English, Spanish and French,
  with verse sharing and notes and highlights saved on your device.
- **People**: add friends by friend code, whether or not you share a group.
- **Activity**: recent check-ins from your groups and friends.
- **Daily reminder** at a time you pick, skipped on days you've already checked in.
- **Widgets** for the Home Screen and Lock Screen with your streak and your groups' progress.

## Layout

```
application/            Expo app (React Native, expo-router)
  app/                  screens
  src/domain/           dates, streaks, codes, group rules, passages, reminders (pure, tested)
  src/backend/          Firestore reads and writes
  firebase/             data rules
  targets/widget/       SwiftUI widget
  test/                 unit tests; test/emulator runs against the Firestore emulator
docs/BACKEND.md         Firebase setup
docs/TESTFLIGHT.md      building and uploading
```

## Checks

```sh
cd application
npm ci
npm run check           # types, lint, unit tests
npm run test:emulator   # data rules and 12-person flows; needs Java 21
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

Lamplight's original code is available under the [MIT license](LICENSE).
