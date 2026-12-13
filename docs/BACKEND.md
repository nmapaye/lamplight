# Backend: Firebase

Lamplight keeps profiles, friends, groups, check-ins, comments and chat in Cloud Firestore, and
signs people in with Sign in with Apple through Firebase Authentication. Everything the app
needs fits Firebase's free Spark plan; no billing account is required.

## Why Firebase

- Groups and friends sync live on every phone through Firestore listeners.
- The data rules (`application/firebase/firestore.rules`) are tested against the real
  Firestore emulator in CI: a full 12-person group, the 13th person being refused, outsiders
  being refused, and forged writes being refused (`application/test/emulator/`).
- The app talks to Firebase with the JavaScript SDK, so there is no native Firebase code to
  maintain.

CloudKit was the other option. It needs no new account, but sharing between people who are
not in each other's contacts is awkward, and it can only be tested on a Mac with Xcode.

## One-time setup (Nathan)

Signing in to Firebase and accepting its terms are yours to do.

1. Open https://console.firebase.google.com with your Google account and choose
   **Create a project**. Any name works, for example `lamplight`. Google Analytics can stay off.
2. **Build > Authentication > Get started > Sign-in method > Apple > Enable > Save.**
   An iPhone-only app needs nothing else on this screen (the Services ID and key fields are
   for web and Android sign-in).
3. **Build > Firestore Database > Create database.** Pick a location near your testers
   (for example `nam5 (United States)`) and start in **production mode**.
4. Put the data rules in place. Either paste `application/firebase/firestore.rules` into
   **Firestore > Rules** and press **Publish**, or from `application/`:

   ```sh
   npx firebase login
   npx firebase deploy --only firestore --project <your-project-id>
   ```

5. **Project settings (gear) > General > Your apps > Add app > Web (`</>`).** Name it
   `Lamplight`; hosting stays off. Firebase shows a `firebaseConfig` block. Copy
   `application/.env.example` to `application/.env` and fill in the six values from it.
   (The iPhone app uses the JavaScript SDK, which reads the web app's settings.)

`application/.env` is ignored by git. The values in it identify the project; the data rules
decide who can read and write.

## Free plan headroom

The Spark plan allows 50,000 document reads and 20,000 writes a day and 1 GiB of storage.
A check-in costs a few writes per group it is shared with, and opening a group reads at most
two weeks of its check-ins (12 people x 14 days). Up to four photos are stored as small JPEGs
(under 400,000 base64 chars combined) inside the check-in, because Firebase Storage needs the paid Blaze plan.

### Multi-photo rollout and mixed-version compatibility

- Zero- and single-photo writes omit `extraPhotos` unless clearing previously stored extras, so new
  clients remain compatible with the `main` Firestore rules prior to a rules rollout.
- Saving 2–4 photos (`extraPhotos`) requires deploying the updated Firestore rules first.
- Under the updated rules, older clients can still read primary photos, react, comment, undo
  check-ins, and perform non-photo partial edits on multi-photo check-ins. Older full-document
  personal `set` overwrites and ambiguous primary-photo patches on multi-photo check-ins are
  rejected so `extraPhotos` cannot be silently dropped or orphaned; modern removal clears
  `extraPhotos` to `[]`.

## Data layout

```
users/{uid}                        name, friend code, personal streak
users/{uid}/checkins/{day}         your check-in for a day; you and your friends read it
friendCodes/{code}                 friend code -> uid
friendships/{a_b}                  pending request or friendship between two people
groups/{gid}                       name, owner, up to 12 member ids, invite code, group streak
groupCodes/{code}                  invite code -> group id
groups/{gid}/checkins/{uid_day}    a member's check-in as shared with the group
groups/{gid}/readingWeeks/{day}    member-visible weekly goal and optional stake, set by the owner
groups/{gid}/checkins/{id}/comments
groups/{gid}/messages
```

A day is the reader's own calendar date on their phone. A group's streak grows on each day
every member checks in.

When an owner deletes a group, the group and its code are removed, and its check-ins,
comments and messages can no longer be read by anyone, because the rules only let members
read them. The client cannot delete other members' documents; a scheduled cleanup function
could remove them later, but that needs the Blaze plan.

## Running against the emulator

```sh
cd application
npm run test:emulator          # needs Java 21
```

To point a development build at a local emulator, set `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST`
in `application/.env` to the computer's LAN address and run `npx firebase emulators:start`.
