# Wellspring backend on Firebase

**Release on hold.** Use the local demo emulator for checks. Deployment and migration
instructions are for the release owner after separate authorization and confirmation of
the existing project and migration state. See the [source of truth](../SOURCE-OF-TRUTH.md).

Wellspring keeps profiles, friends, groups, check-ins, comments and chat in Cloud Firestore, and
signs people in with Sign in with Apple through Firebase Authentication. Everything the app
needs fits Firebase's free Spark plan; no billing account is required.

## Why Firebase

- Groups and friends sync live on every phone through Firestore listeners.
- The data rules (`application/firebase/firestore.rules`) are tested against the real
  Firestore emulator in CI: a 45-person group, outsiders being refused, and forged writes
  being refused (`application/test/emulator/`).
- The app talks to Firebase with the JavaScript SDK, so there is no native Firebase code to
  maintain.

CloudKit was the other option. It needs no new account, but sharing between people who are
not in each other's contacts is awkward, and it can only be tested on a Mac with Xcode.

## One-time setup (Nathan)

Signing in to Firebase and accepting its terms are yours to do.

1. For an existing installation, confirm the project with the owner before proceeding.
   Only for an authorized new environment, open https://console.firebase.google.com and
   choose **Create a project**. The display name can be Wellspring. Keep existing project IDs
   and hosting domains unchanged. Google Analytics can stay off.
2. **Build > Authentication > Get started > Sign-in method > Apple > Enable > Save.**
   When deleting an account, Wellspring attempts to revoke the Sign in with Apple token.
   Account deletion can succeed even if revocation fails. In that case, the app tells the
   person that Wellspring may still be listed under Sign in with Apple.

   For an authorized setup, follow Firebase's
   [token revocation guide](https://firebase.google.com/docs/auth/ios/apple#token_revocation).
   The setup fields include the **Services ID** and, under **OAuth code flow configuration**,
   the **Apple Team ID**, **Key ID** and **private key**. Keep the key out of the repository.

   During an authorized iPhone test, record account deletion and Apple revocation separately.
   Check Settings > your name > Sign in with Apple and record whether Wellspring is still listed.
3. **Build > Firestore Database > Create database.** Pick a location near your testers
   (for example `nam5 (United States)`) and start in **production mode**.
4. Put the data rules and indexes in place, from `application/`:

   ```sh
   npx firebase login
   npx firebase deploy --only firestore --project <your-project-id>
   ```

   This deploys `firebase/firestore.rules` and `firebase/firestore.indexes.json`. Pasting the
   rules into the console is not enough: "My groups", the prayer list and deleting an account
   need the indexes, and the emulator doesn't check for them. New indexes take a few minutes to
   build; **Firestore > Indexes** shows when they are ready. Run this again whenever either file
   changes, before a build that needs the change goes to TestFlight or App Review.

5. **Project settings (gear) > General > Your apps > Add app > Web (`</>`).** Name it
   `Wellspring`; leave its hosting box unticked (step 6 sets up Hosting). Firebase shows a
   `firebaseConfig` block. Copy `application/.env.example` to `application/.env` and fill in
   the six values from it. (The iPhone app uses the JavaScript SDK, which reads the web app's
   settings.) Put `EXPO_PUBLIC_SUPPORT_EMAIL` in it too: Settings shows it as Contact us, and the
   website and policies list it. App Review looks for a way to reach you.

   Then add an **iOS app** on the same screen with bundle id `com.nmapaye.lamplight`, which
   Firebase's Sign in with Apple guide asks for. Skip the file and code it offers.
6. **The website.** Firebase Hosting serves it free on the Spark plan:
   - `/`: the support page (contact, how to report, block and delete an account)
   - `/terms` and `/privacy`: the Terms of Use and Privacy Policy, the same text the app shows
     (`application/src/legal.ts`)
   - `/join/CODE` and `/friend/CODE`: where invite links land when the app isn't installed

   From `application/`:

   ```sh
   npm run site                                          # builds build/site, to look at first
   npx firebase deploy --only hosting --project <your-project-id>
   ```

   Deploying builds the site again first. It's at `https://<your-project-id>.web.app`, the
   app's default invite host. Set `EXPO_PUBLIC_LINK_HOST` only if the site uses a different
   bare hostname (no scheme or path). Set `EXPO_PUBLIC_TESTFLIGHT_URL` during beta, or
   `EXPO_PUBLIC_APP_STORE_URL` when the app is available publicly, before deploying the site.

   The site serves `/.well-known/apple-app-site-association` as JSON for the app's team
   and bundle identifier. Verify the exact invite host returns it with HTTP 200, no redirect,
   and the `/join/*` and `/friend/*` paths. The generated iOS associated domain uses
   the same host. Deploy Hosting before signing and installing the new build; see
   `docs/TESTFLIGHT.md` for the phone checks. No Firestore deployment is needed for an invite-only change.

`application/.env` is ignored by git. The values in it identify the project; the data rules
decide who can read and write.

## Moving the first build's data

Build 0.1.0 kept a group's members in a list on the group. Now each has a document, so groups it
made have to be converted once. These steps were rehearsed on the emulator, not on a real project.

**Deploy the new rules first, then run the script straight away.** The new rules freeze the old
data; under the old ones, someone who joins while the script runs is lost. From the deploy on,
0.1.0 can't list groups, log, join or delete an account, so everyone on it needs the new build.

To keep the data, from `application/` in one terminal:

1. Run `npm ci` and `npx firebase login`.
2. Make a key under **Project settings > Service accounts > Generate new private key**, and keep
   it outside the repository: `export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json`
3. Dry run. Keep its output, the only record of the old member lists, since exports need a paid
   plan. Stop if a "skipped" warning names a group's owner.

   ```sh
   npx --yes -p firebase-admin@13 node scripts/migrate-members.mjs --project <your-project-id> | tee ~/wellspring-dry-run.txt
   ```

4. `npx firebase deploy --only firestore --project <your-project-id>`
5. At once, the command from step 3 with `--write` and without `| tee …`. Run it a second time:
   it should say it made 0 writes. Running it again is safe.
6. Wait until **Firestore > Indexes** shows every index ready. The app can't list groups before.
7. `unset GOOGLE_APPLICATION_CREDENTIALS`, delete the key file, and delete the key in the console.

To start fresh instead, skip the key and the script: deploy as in step 4, then delete everything
with `npx firebase firestore:delete --all-collections --project <your-project-id>`. That's
permanent, and there's no backup on the free plan.

The Editor role is enough for all of this, going by Google's role reference.

## Free plan headroom

The Spark plan allows 50,000 document reads and 20,000 writes a day and 1 GiB of storage, and
for Hosting 10 GB of files and 360 MB of downloads a day; the website is under 1 MB.
A check-in costs a few writes per group it is shared with, plus one per photo in each place,
and opening a group reads at most two weeks of its check-ins (12 people x 14 days).

### Editing a quiet time

Only today's quiet time can be logged, changed or taken back, and saving shares it with every
group you're in (`saveWithAllGroups`). It reads your memberships and the current group copies
from the server, then writes your own copy and one per group, adding any that's missing. Each
group write reads the copy inside a transaction: an edit requires an existing copy, and a new
share requires an absent one. If a copy changes between the reads, before anything is saved, it
reads them again once. A group that fails doesn't stop the others; the screen names it and keeps
the photos, and saving again tries it.

Camera Add shows the retained and new photos together before Log. If another device
saves the entry in the meantime, it must be reopened. The editor checks before removing
group copies and in the personal write transaction. A save never prepends unseen photos.

Removal reads the parent before each page of comments. The app writes each new comment
and its parent count together, so a late comment causes a retry. The last page, photos,
parent and reader mark are removed together.

When the server denies access to one group, the editor marks it unavailable and leaves
any copy there alone. The personal entry and other groups can still be saved. A connection
failure while checking groups requires a retry. If access changes during save, reload the
audience before writing. Keep choices across connection retries for the same account
and day. On a sharing conflict, keep exclusions and discard pending additions.

Account deletion clears phone photos before releasing the profile and name claims. If file
removal fails, the person can still reach Settings and retry. Some records may already be
gone. Check Apple revocation separately from deleting the sign-in account.

The old editor selected every group on reopen and skipped rather than removed excluded copies.
The regression tests in `application/test/emulator/sharing.test.ts` use a fresh reader after
edits, check the retained group and private photo collections, and exercise a stale editor.

### Photos

Firebase Storage needs the paid Blaze plan, so photos are small JPEGs in Firestore: up to three
per check-in, each at most 300,000 base64 characters. Each photo is a document of its own,
`photos/{0|1|2}` under the check-in and under each group copy, so lists, streaks, Activity and
calendars read check-ins without photos. The app reads a photo only when it scrolls into view.

Others see a new photo document for 7 days after it was posted. The rules enforce that: a photo's `postedAt`
must be the time of the write (`request.time`), and nobody can read it once
`postedAt + 7 days` has passed. The app can't write `request.time + 7 days` exactly, so the
rules compare against `postedAt` rather than storing an expiry. Editing a quiet time keeps the
photos it already had as they were; new photos start their 7 days when they're added. A copy
shared with a group joined later keeps the original `postedAt`, and goes without photos whose
days are over.

Firestore's TTL deletes and Cloud Functions both need billing, so the app removes photos
itself: when it opens (at most once an hour after that), it finds your check-ins whose
`photosPostedAt` is over 7 days old, in any group, including ones you left, deletes their
photo documents by id and clears `photosPostedAt`. That query needs the `checkins`
collection-group index on `uid` and `photosPostedAt` in `firebase/firestore.indexes.json`;
deploy it with the rules (step 4 above). Until the index is built, the query fails and nothing
is removed, but the rules still hide the photos on time. A photo stays on the server past its
days until its poster opens the app again. Deleting your account deletes every photo with its
check-in (see "Deleting an account" below).

The app also tries to save your photos in the app's documents folder on the phone you posted from
(`photos/{uid}/{day}/`), so you keep seeing them after their 7 days. iPhone backups include
that folder. It doesn't sync between devices, and deleting the app without a backup loses it.

Sizing: someone who posts one photo a day to two groups keeps about 21 photos on the server at
a time (7 days x 3 copies), roughly 3 MB, so 1 GiB is enough for about 300 such people.

Check-ins from builds before photo documents kept photos inside the check-in, as `photos` (a
list) or `photo` (one); the app still shows them, and they stay until the check-in is deleted.
The rules no longer accept new photos inside a check-in.

## Data layout

```
users/{uid}                        name, friend code, username, personal streak, picture,
                                   favorite verse (kept, no longer shown or edited)
users/{uid}/checkins/{day}         your check-in for a day: passages, note, `photoCount` and
                                   `photosPostedAt` (when the newest photos were posted; removed
                                   once they're deleted); you and your friends read it
users/{uid}/checkins/{day}/photos/{0|1|2}
                                   one photo: base64 JPEG, `uid`, `postedAt`; readable by you
                                   and your friends for 7 days after `postedAt`
users/{uid}/settings/main          the up to 3 groups you pinned to Main, and the people you
                                   blocked (up to 500); only you read it
users/{uid}/settings/stats         your lifetime reading: every chapter you've logged (a hex
                                   bitmap, one bit per chapter of the Bible) and your longest
                                   streak; updated each time you log; only you read it
users/{uid}/nudges/{from_day}      a group member's reminder to read today: `from`, the group
                                   and the day; you and the sender delete it
friendCodes/{code}                 friend code -> uid
usernames/{name}                   username -> uid; claimed with the profile change, so each is
                                   taken once, and freed when you change it or delete your account
friendships/{a_b}                  pending request or friendship between two people
groups/{gid}                       name, owner, invite code, join mode, reading plan, this
                                   week's passage (set by admins, shown at the top of Notes)
groups/{gid}/members/{uid}         one per member: name, role, and how and when they joined
groups/{gid}/membershipHistory/{period}
                                   completed membership period: join and departure timestamps
groups/{gid}/requests/{uid}        a request to join a group that approves new members: `uid`,
                                   name and the code used; admins approve or decline it
groups/{gid}/days/{day}            who read on a day, for the week, calendar and group streak
groupCodes/{code}                  invite code -> group id
groups/{gid}/checkins/{uid_day}    a member's check-in as shared with the group, with the same
                                   photo record
groups/{gid}/checkins/{id}/photos/{0|1|2}
                                   the group copy's photos; members read them for 7 days
groups/{gid}/readingWeeks/{day}    member-visible weekly goal and optional stake, set by admins
groups/{gid}/checkins/{id}/comments
groups/{gid}/messages
groups/{gid}/prayers
reports/{rid}                      a report of a post or profile: who sent it, whose it is, the
                                   document's path, the reason and the post's words; the app can
                                   send one but never read it
```

A day uses the reader's local calendar and weeks run Sunday through Saturday.

A day is complete for a group when everyone who was in it at the end of that day read. The group
streak is the complete days in a row up to today, or up to yesterday while today is still open,
so one person missing a day ends it. The app only logs today, so a past day can't change. The phone
works this out from the day documents (`src/domain/completion.ts`); nothing stores a streak.
Group stats, from the top of the group page, add up every day since the group started: quiet times logged and complete
days. Days older than 60 are read once when they're needed, not watched.

- Each member counts from the day they joined, in the ring, "X of N", the who-finished sheet and
  the streak. A quiet time from before that day doesn't count for the group. Leaving or being removed stops counting from that day and saves
  the join and leave dates to `membershipHistory` in the same write, so past days still expect
  the people who were there. Departures before this existed left no dates.
- A reader mark from someone who left later that day still counts, and so does one from someone
  whose dates weren't kept.
- Groups over 100 members (`ROSTER_LIMIT`) go by how many members they have now, because reading
  every member's dates would use too much of the free plan's daily reads.

Deploy the membership history rules and indexes before releasing a build that uses them.

Lifetime reading in `settings/stats` is counted from the check-ins the app reads to recount
your streak, the last 400 days. Chapters counted once stay counted, so reading older than
that is missing only for accounts that logged it before the stats document existed.

### Deleting an account

Settings > Delete account deletes the person's check-ins with their photos, comments, chat
messages, prayer requests and join requests in every group, including ones they left or were
removed from, then their reactions and their place in each group they're in, the nudges they sent and got, and their
friendships, settings, codes, username and profile (`src/backend/account.ts`). The rules let
whoever wrote a post delete it without being a member. The dates they were in
groups go too, so their group's past days count the people who are left.

Posts are found with collection-group queries that need the indexes in
`firebase/firestore.indexes.json`. Deploy the rules and indexes together (step 4 above). While
an older post index is missing, deletion can finish leaving posts in groups the person had left,
their join requests and the nudges they sent. Deletion stops with an error
while the membership-history index is missing, and can be run again. Three things stay by design, all in groups the
person had already left: other people's comments on their check-ins, a comment count that can read
one too high after their comment is deleted, and their reactions and praying marks, which carry
their user id and no name. Deletion reads from the server only, so without a connection it stops
with an error, and running it again finishes the job.

## Reports and blocking

Anyone can report someone else's chat message, prayer request, shared quiet time, comment or
profile, and block a person from their profile or from anything they posted. Blocking is
private: it ends any friendship or request between you and hides their posts, comments, friend
requests and nudges on your phone. They aren't told, and they can still see what you post in
groups you share.

Reports are only readable in the Firebase console: **Firestore Database > Data > reports**.
The Terms of Use promise a review within 24 hours, so check the collection every day once the
app is public. Each report has `path`, the document reported, and `text`, the words of the
post, so a report still makes sense after the post is gone. To act on one:

- Delete the document at `path` when it breaks the Terms.
- Stop the person posting again: **Authentication > Users**, find their uid (the report's
  `about`), then **⋮ > Disable account**. Disabling keeps their data for review; deleting the
  sign-in alone would leave their posts behind. Delete their posts as you would a reported one.

Posts with strong profanity or slurs are refused before they're saved
(`application/src/domain/moderation.ts`). The list leaves out words the Bible uses. The check
runs in the app, so it doesn't stop someone writing to Firestore with their own code; reports
cover that.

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
For the iOS Simulator, `127.0.0.1` works, and the `.env` can use a `demo-` project id with
placeholder values, so nothing reaches a real project.

A development build pointed at the emulator also shows "Sign in as a test person" on the
sign-in screen. Each tap makes a new anonymous account on the emulator, so you can try the
app without an Apple ID and sign out to come back as someone else. Release builds and builds
against the real project never show it.
