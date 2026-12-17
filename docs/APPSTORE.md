# App Store submission

What's in the app for App Review, and what goes in App Store Connect. Nathan is the account
holder and David is an App Manager. `docs/TESTFLIGHT.md` covers the build and upload.

The listing below was entered in App Store Connect on December 14, 2026 and hasn't been submitted.
Still missing there: the support and privacy links, the demo group's code, the contact details for
App Review, and the build. The privacy answers are saved but not published, because they need the
privacy link first.

## In the app already

| App Review asks for | Where it is |
| --- | --- |
| Terms that rule out objectionable content and abusive users, agreed to before use (guideline 1.2) | A box to tick when setting up a profile, and the links on the sign-in screen. Text in `application/src/legal.ts`; also Settings > Help and policies |
| A way to report content (1.2) | Long-press a chat message or comment, tap a prayer request, or tap ••• on a quiet time, a note or a profile, then Report; a group from its settings. Saved to `reports/` |
| A way to block abusive users (1.2) | Block in the same menus and on profiles, which also files a report; Settings > Blocked people |
| Filtering objectionable content (1.2) | Posts, names, usernames, group names and verses with strong profanity or slurs are refused (`application/src/domain/moderation.ts`) |
| Contact information (1.2) | Settings > Help and policies > Contact us, the website's home page, and the end of both policies |
| Account deletion in the app (5.1.1) | Settings > Delete account also attempts to revoke Apple access. Check revocation separately because Wellspring account deletion can succeed without it. |
| Privacy policy in the app and on the web (5.1.1) | Settings > Help and policies > Privacy Policy, and `/privacy` on the website |
| Sign in with Apple (4.8) | The only sign-in |
| A privacy manifest and purpose strings (5.1.1) | `application/app.json`: name, user id, photos, messages and other posts, for app functionality only; camera and photo prompts say what they're for. The widget has its own manifest in `application/targets/widget/PrivacyInfo.xcprivacy` |
| Export compliance | `ITSAppUsesNonExemptEncryption` is false |

## Before the first submission

1. In `application/.env`, set `EXPO_PUBLIC_SUPPORT_EMAIL` (an inbox someone reads daily) and,
   after step 2, `EXPO_PUBLIC_LINK_HOST`.
2. Deploy the website and the data rules and indexes (`docs/BACKEND.md`, steps 4 and 6):

   ```sh
   cd application
   npx firebase deploy --only firestore,hosting --project <your-project-id>
   ```

3. If the project has groups from build 0.1.0, don't start with step 2's command: follow
   `docs/BACKEND.md` > Moving the first build's data, which deploys the rules and converts the
   groups right after. Then deploy the website with `--only hosting`.
4. Make a demo group for the reviewer, so there's something to report and block: create it
   on one account, join it from a second (a second Apple ID on another device or the Simulator),
   and post a quiet time, a chat message and a prayer request from the second account. Leave
   Joining on "Anyone with the code", so the reviewer gets in without waiting for an admin.
   Note the group code for the review notes.
5. Build, archive and upload version 1.0.0 as in `docs/TESTFLIGHT.md`, and try it from
   TestFlight on a clean iPhone.
6. Once the app record exists, its App Store link is
   `https://apps.apple.com/app/id<Apple ID>` (App Information > Apple ID). Put it in
   `EXPO_PUBLIC_APP_STORE_URL` and deploy the website again, so invite pages link to it.

## App Store Connect

**App Information**
- Name: Wellspring: Read Together ("Wellspring" alone is taken). The name under the icon stays
  Wellspring.
- Subtitle (30 characters): Read the Bible with friends
- Category: Reference, with Lifestyle second.
- Content rights: the app shows no third-party content. The Bible translations are public
  domain.
- Age rating: 13+. Yes to user-generated content and to messaging and chat, No or None to the
  rest. Apple works that out as 4+, and "Override to Higher Age Rating" raises it: Apple requires
  the rating to match the minimum age in the Terms, which is 13 (`MINIMUM_AGE` in
  `application/src/legal.ts`). Change both together.
- Price: free. Availability: the United States only, so the EU's trader status and mainland
  China's filings aren't needed yet.
- License agreement: Apple's standard one works, because the Terms people agree to in the app
  carry the zero-tolerance rule. To use the Terms as the license agreement instead, paste the
  text from `https://<host>/terms`; it includes the terms Apple requires of a custom one.

**App Privacy**
- Privacy Policy URL: `https://<host>/privacy`
- Data collection, all linked to the person, none used for tracking, all for App
  Functionality: Contact Info > Name; Identifiers > User ID; User Content > Photos or Videos,
  Emails or Text Messages (group chat) and Other User Content (quiet times, comments, prayer
  requests). This matches the privacy manifest in `application/app.json`.

**Version 1.0.0**
- Support URL: `https://<host>/`
- Promotional text: Read the Bible each day with your friends and groups. Log a quiet time in
  seconds, keep your streak, and see who has read today.
- Keywords: `bible,quiet time,devotional,reading plan,streak,accountability,prayer,small group,scripture,church`
- Description:

  > Wellspring helps you read the Bible every day with the people you care about.
  >
  > Log your quiet time with a photo, the passages you read and a note. Keep a daily streak, and
  > see every day you've read on a calendar.
  >
  > Read together in groups of any size. See who has read today, follow a shared reading plan,
  > set a weekly goal, and keep a group streak. Comment on each other's quiet times, chat, share
  > prayer requests and nudge a friend who hasn't read yet.
  >
  > The Bible is built in and works offline, in the World English Bible, the American Standard
  > Version, Reina-Valera 1909 and Louis Segond 1910, with highlights and notes.
  >
  > Home Screen and Lock Screen widgets show your streak and your groups' progress, and a daily
  > reminder comes at the time you pick.
  >
  > No ads, no tracking.

- Copyright: 2026 Nathaniel Mapaye and David Joseph
- Screenshots: Apple requires the medium iPhone size (1206 × 2622) and uses it for every iPhone;
  the 6.9-inch size (1320 × 2868) is optional. `docs/app-store-screenshots/` has seven at 1320 ×
  2868, and `sips -z 2622 1206 <file> --out <copy>` makes the required size. In upload order:
  the main page, a group, a quiet time, a profile, chat, prayer requests and the Bible. They
  come from the iPhone 18 Pro Max Simulator with demo people and photos drawn for them, so no
  real person or photo appears.
- App Review notes:

  > Wellspring is for reading the Bible each day with friends and groups. Sign in with Apple
  > opens or creates an account. The offline Bible is also available from the sign-in screen.
  > New users choose a username and accept the terms on the welcome screen.
  > In Log quiet time, select the demo group under Share with to post to it. Friends see
  > entries on your profile. Turning a group off and confirming removes its copy.
  >
  > To see group features with other people's posts, join our demo group: People > + next to
  > Your groups > Join a group, code XXXXXX. (Before you're in any group, Main also has an
  > "Add or join a group" card.)
  >
  > Group chat, prayer requests and settings are under ••• on a group's page.
  >
  > Report: long-press a chat message or a comment, tap a prayer request, or tap ••• on a
  > quiet time, a profile, a friend's quiet time in Activity or a note in a group's Notes. A
  > group can be reported from its Group settings. Block: the same menus (each says Block and
  > the person's name), or a profile; blocking also attempts to notify us. Settings > Blocked people
  > lists blocked users (Settings is the gear on your profile: tap your picture at the top
  > right). Posts with profanity or slurs are refused. Before using the app, people tick that
  > they agree to the Terms of Use, which don't allow objectionable content or abusive users;
  > they're also in Settings > Help and policies. We review reports within 24 hours and remove
  > the content and the user.
  >
  > Delete account: Settings > Delete account. The camera and photo library are only used to add
  > photos to a quiet time, a chat message, your profile or a group. Reminders are local
  > notifications.

- Verify full reviewer access in a clean session before submitting. A group code is only for
  joining after sign-in. Avoid using a personal Apple Account as a shared demo login.
- Before submitting, replace `XXXXXX` with the demo group's code. The group must have
  posts from at least one other account, and its code must let anyone join.

## After release

- Check **Firestore Database > Data > reports** and the support inbox every day. The Terms
  promise a review within 24 hours; `docs/BACKEND.md` > Reports and blocking says how to
  remove a post and stop a person.
- If the Terms or Privacy Policy change, change `application/src/legal.ts` (with its date) and
  deploy the website; the app picks up the text in its next build.
- Raise `ios.buildNumber` for every upload, and `version` for every App Store release.
