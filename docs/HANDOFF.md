# Wellspring handoff from December 7, 2026

**Historical reference.** This describes an older revision. For the current repository,
group model and release hold, see the [source of truth](../SOURCE-OF-TRUTH.md)
and [backend notes](BACKEND.md).

For Orchestrator and Dottie. Written 2026-12-07 by Claude from a read-only look at
`nmapaye/lamplight` main (`2d0298c`). The local branches on Nathan's Mac (`dot/groups-100`
at `117401c`, `dot/ios-native-invites`) are known only from Dottie's Dec 6 note.

## Where things stood on December 7

- The release checkout at the time was `nmapaye/lamplight` on Nathan's Mac. The team also
  used `nmapaye/kenbunshoko` for reference.
- Build 0.1.0 (1) is in Nathan's one-person internal TestFlight group. Apple sign-in works.
- `main` still caps groups at 12 (`MAX_GROUP_SIZE`, rules `sizeOk()`); `dot/groups-100`
  raises it to 100.
- Nathan's ask (Dec 7): Yoked's strong features, no ads, upsells or side features,
  **unlimited** group size, and a TestFlight build good enough to hand to challenge members.
  On Dec 7 Nathan chose unlimited first, so the challenge build waits for the new member model.
- Reference code: `nmapaye/kenbunshoko` branch `claude/unlimited-groups-reference` holds an
  unlimited-group data layer (rules, backend, 20 passing emulator tests, half the screens).
  It was built on that repository's older main. The shared app later adopted the new
  membership model in [#5](https://github.com/nmapaye/lamplight/pull/5).

## 1. Yoked features against Wellspring main

Wellspring already included these features at that revision.

- Daily check-in with passage, note and photo; personal and group streaks.
- Groups with invite codes and links, friends, adding friends to a group.
- Group feed with reactions and threaded comments; group chat (text).
- Weekly reading goal with a stake (`readingWeeks`) and the week grid.
- In-app Bible reader with four bundled translations (WEB, ASV, LSG, RV1909), verse
  highlights and notes.
- History screen, widget, local daily reminders, account deletion.

Worth building (in rough order of value for a challenge):
1. **Unlimited groups** with admins (see section 2).
2. **Approval joins**: a group can be open to anyone with the code or need an admin's yes.
3. **Shared reading plan**: one reading per day for the whole group (Bible in a year,
   NT in 90 days, Gospels in 30, custom range). The reference branch has
   `src/domain/plans.ts` with presets and tests.
4. **Nudges**: tap someone who hasn't read today; one per person per day.
5. **Prayer requests**: post, "praying" count, mark answered, archive.
6. **Streak calendar** month view, check in for yesterday, milestone celebrations.
7. **Group details**: description and photo; profile photos.
8. **Chat**: photos, reactions, drafts kept per group.
9. **Insights**: who read most this week, best day, group streak explanation.
10. **Weekly recap** local notification (Saturday evening).
11. Events with RSVP, public groups with Explore: lower value; leave until after the challenge.

Cut, matching Nathan's "no bloatware": Pro subscription and paywalls, ads, support chat,
mood or "pulse" check, typing and online indicators. Verse of the day was built, then taken
off Today on Dec 12.

## 2. From the 100 cap to unlimited

`main` keeps members as an array on the group document (`memberIds`) and checks
membership in rules with `me() in groupDoc(gid).memberIds`. That works at 100. These are
the places that break or get slow as a group grows past a few hundred:

Rules (`application/firebase/firestore.rules`)
- `sizeOk()` caps the array. Removing the cap alone leaves every other issue below.
- Every join, add and leave rewrites the one group document. Firestore handles about one
  sustained write per second per document, so a challenge launch where hundreds join in
  minutes will see contention errors on join. This is the main reason to move members out
  of the array.
- `readingWeeks` requires `memberIds == groupDoc(gid).memberIds`, so a weekly goal fails
  to save whenever anyone joined since the page loaded.
- The group `streak` field is written by any member; with many members those writes collide.

Queries and app code
- `watchMyGroups` uses `where('memberIds', 'array-contains', me)` and delivers the full
  array of every group, on every change, to every member.
- `session.tsx` loads a profile for every member of every group (`loadProfiles` over all
  `memberIds`): one read per member, per app launch.
- `completeGroupDay` reads every check-in for the day; `watchGroupWeek` reads every
  check-in for the week. Both grow with members times days.
- `deleteMyData` reads every check-in in every group to find your comments. Slow for a
  large or old group.
- `components.tsx` renders `AvatarRow` and "N of 12" over all members; `weekGrid` and
  `dayStatus` build a row per member; `add.tsx` and `settings.tsx` list every member.
- `sync.ts` sends each group's full `memberIds` and names to the widget.
- The group document has a 1 MiB limit; `memberIds` plus the `joins` map run out around
  15,000 to 20,000 members.

What the reference branch does instead (a tested way through, port as needed)
- `groups/{gid}/members/{uid}` holds `{name, sortName, role, via, joinedAt}`; rules check
  membership with `exists()` on that document, so joins write separate documents.
- "My groups" is `collectionGroup('members').where('uid', '==', me)`, which needs a field
  override in `firestore.indexes.json` and a CLI deploy of indexes.
- Member count comes from `getCountFromServer`; member lists page 50 at a time in name order
  with prefix search on `sortName`.
- `groups/{gid}/days/{day}` holds `{readers: {uid: true}}`, written in the same batch as each
  check-in, so "who read today" and the group streak cost one read per day.
- Group streak counts days where everyone in the group read, worked out on the device from the
  day documents; nothing writes a shared streak field.
- Roles: owner, admins, members. Admins approve requests, edit details, make codes, remove
  members. Owner hands over the group or deletes it.
- Known limit: one `days` document per day holds every reader's id, so past about 20,000
  readers on one day it needs sharding or a server counter.

The earlier Wellspring build had live testers (Nathan only, per Dottie's note). Moving from
`memberIds` to a members subcollection needs a one-time copy for existing groups, or a
fresh Firestore, before the new rules go live.

**Decision (Nathan, 2026-12-07): unlimited first.** Build the members-subcollection model
above, with its rules, indexes and emulator tests, before the challenge build ships. The
100 cap on `dot/groups-100` is an interim step, not the challenge release.

## 3. TestFlight checklist for challenge members

Before inviting anyone outside Nathan's internal group (all App Store Connect steps are his):
- [ ] External testing group created; first build passes Beta App Review.
- [ ] Test Information filled in: beta description, feedback email, privacy policy URL,
      and sign-in notes for the reviewer (Sign in with Apple; how to join a test group code).
- [ ] Privacy policy page hosted (Firebase Hosting can serve it free with the join page).
- [ ] Public TestFlight link, or invite list, chosen by Nathan; the tester count and which
      challenge members get it are his decision.
- [ ] Invite path for people with no app yet: the share text carries the TestFlight link
      and the group code, and the app remembers a code opened before sign-in so a new
      tester lands in the group after onboarding.
- [ ] Universal links (`apple-app-site-association` on the hosting site and the
      associated domain in `app.json`) if invites should open the app from a web link.
- [ ] Report and block for user content (check-ins, comments, chat). App Review asks for
      this in apps with user content; Beta App Review may too.
- [ ] Crash-free first launch with no `.env` mistakes: an error screen with a retry, and a
      crash reporter if Nathan wants one.
- [ ] Firestore rules and indexes deployed with the build that needs them.
- [ ] `ios.buildNumber` raised for every upload.
- [ ] A test pass on a clean iPhone: install from the link, sign in, join by link and by
      code, check in, nudge, comment, delete account.

## Splitting the work

Avoid editing the same files at once. A workable split if Nathan picks unlimited:
- Data and rules: `firebase/`, `src/backend/`, `test/emulator/`.
- Screens: `app/group/[id]/*`, `app/(tabs)/*`, `src/components.tsx`.
- TestFlight pieces: hosting files, `app.json`, `docs/TESTFLIGHT.md`, `docs/BACKEND.md`.
