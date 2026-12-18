// The Terms of Use and Privacy Policy, written once: the app shows them (app/legal/[doc].tsx) and
// scripts/build-site.ts turns them into the website's pages. The privacy policy describes what the
// code stores; change it in the same pull request as anything that stores something new.

/** A block is a paragraph, or a bulleted list when it's an array. */
export type LegalSection = { heading: string; blocks: (string | string[])[] };
export type LegalDoc = { slug: LegalSlug; title: string; updated: string; intro: string; sections: LegalSection[] };
export type LegalSlug = 'terms' | 'privacy';

export const LEGAL_UPDATED = 'December 15, 2026';

/** The youngest age Wellspring is for. */
export const MINIMUM_AGE = 13;

function contactLine(contact: string | null): string {
  return contact ? `Write to ${contact}.` : 'Use the support link on Wellspring’s App Store page.';
}

export function termsOfUse(contact: string | null): LegalDoc {
  return {
    slug: 'terms',
    title: 'Terms of Use',
    updated: LEGAL_UPDATED,
    intro:
      'These terms cover your use of Wellspring, an app for reading the Bible each day with friends and groups. By creating an account you agree to them.',
    sections: [
      {
        heading: 'Who can use Wellspring',
        blocks: [
          `You need to be at least ${MINIMUM_AGE} years old. You sign in with your Apple ID, and you’re responsible for what happens under your account.`,
        ],
      },
      {
        heading: 'No objectionable content or abuse',
        blocks: [
          'Wellspring has no tolerance for objectionable content or abusive users. You agree not to post, send or share anything that is:',
          [
            'sexually explicit, violent, hateful or harassing',
            'threatening, bullying or meant to embarrass someone',
            'slurs, or content that attacks people for who they are',
            'spam, scams or advertising',
            'someone else’s private information, or content you don’t have the right to share',
            'illegal, or encouraging something illegal',
          ],
          'You also agree not to impersonate anyone or use Wellspring to contact people who have blocked you.',
        ],
      },
      {
        heading: 'Reports, blocking and removal',
        blocks: [
          'Anyone can report a message, prayer request, quiet time, comment or profile, and block the person who posted it. Blocked people’s posts are hidden from you.',
          'The Wellspring team reviews reports within 24 hours. When something breaks these terms we remove it, and we remove the account of the person who posted it.',
          'Wellspring also refuses posts with strong profanity or slurs.',
        ],
      },
      {
        heading: 'Your content',
        blocks: [
          'What you post stays yours. You allow Wellspring to store it and show it to the people you share it with, only to run the app. Delete a post, or your whole account, at any time.',
          'The Bible translations in Wellspring are in the public domain.',
        ],
      },
      {
        heading: 'Ending your account',
        blocks: [
          'You can delete your account in Settings at any time. We may suspend or delete an account that breaks these terms.',
        ],
      },
      {
        heading: 'The app as it is',
        blocks: [
          'Wellspring is provided as it is, without warranties, and may change or stop. To the extent the law allows, Wellspring isn’t liable for losses from using it.',
        ],
      },
      {
        heading: 'Apple',
        blocks: [
          'These terms are between you and Wellspring, not Apple. Apple isn’t responsible for Wellspring or its content, has no duty to maintain or support it, and isn’t responsible for any claims about it, including product, legal or intellectual property claims. If the app fails to work as described, you may notify Apple, and Apple will refund the purchase price, if any; Apple has no other warranty obligation. Apple and its subsidiaries can enforce these terms as third-party beneficiaries. You confirm you aren’t in a country under a U.S. embargo and aren’t on a U.S. list of prohibited or restricted parties.',
        ],
      },
      {
        heading: 'Changes and contact',
        blocks: [
          'If these terms change, we update this page and its date. Using Wellspring after a change means you accept it.',
          `Questions or a problem to report? ${contactLine(contact)}`,
        ],
      },
    ],
  };
}

export function privacyPolicy(contact: string | null): LegalDoc {
  return {
    slug: 'privacy',
    title: 'Privacy Policy',
    updated: 'December 18, 2026',
    intro:
      'Wellspring uses the information below to help you read with friends and groups. It has no ads, no tracking and no analytics. It doesn’t sell your data.',
    sections: [
      {
        heading: 'What Wellspring keeps',
        blocks: [
          [
            'Your account: an identifier from Sign in with Apple, and your name if you share it. Wellspring doesn’t ask Apple for your email address.',
            'Your profile: the name and username you choose, a friend code, your reading streak and the chapters you’ve logged, and the picture and favorite verse you add.',
            'For each quiet time, Wellspring stores the day, passages, note and up to three photos.',
            'What you share with groups and friends: chat messages and photos, comments, reactions, prayer requests, the requests you mark with “Praying”, nudges, weekly goals, groups you create and join with the dates you joined and left, and friend requests.',
            'Wellspring uses your friendships to show friends one another’s quiet times. The passages you log and the prayers you mark can reveal your religious beliefs.',
            'The people you block, and the reports you send, including the words of the post you reported.',
          ],
        ],
      },
      {
        heading: 'Who sees it',
        blocks: [
          [
            'Your name, username, picture, favorite verse and streak: people signed in to Wellspring, so friends and groups can find you.',
            'Your quiet times: you and your friends, and the members of every group you’re in when you log them. Each one is shared with all your groups.',
            'Friends and group members can see new quiet-time photos you share with them for 7 days after you post them. The server then blocks new requests for each expired photo. After the last photo in an entry expires, the app tries to delete the server copies when you use it. Copies can remain longer if you don’t return or cleanup fails.',
            'Photos saved inside entries by earlier test versions can remain visible to people who can read the entry beyond 7 days. Delete the entry to remove those photos.',
            'Group chat, comments and prayer requests: the members of that group.',
            'Only you can open your pinned groups list, blocked list and lifetime reading totals in the app. Wellspring saves them with your account.',
            'Only the Wellspring team can read reports. When you block someone, the app also tries to send the team a report identifying both accounts. Reports remain after account deletion.',
          ],
          'The Wellspring team can see stored data when it’s needed to run the app or act on a report.',
        ],
      },
      {
        heading: 'On your iPhone only',
        blocks: [
          'Bible highlights and notes, reminder times, weekly recap and selfie preferences, and your Bible translation choice stay on your iPhone. Reminders are local notifications; Wellspring doesn’t use push notifications. The Home Screen widget reads your streak and your groups’ progress from the app.',
          'Wellspring also tries to save your quiet-time photos on the iPhone you posted from. When it succeeds, you can still see those copies after 7 days. iPhone backups include them. They don’t sync to other devices. Deleting the app without a backup deletes your local copies.',
          'To show lists and rings quickly, Wellspring keeps small copies of photos you’ve seen on your iPhone. Yours are deleted with the quiet time. Other people’s stop showing after their 7 days, and the app deletes them the next time you open it. Signing out deletes all of them.',
        ],
      },
      {
        heading: 'Services Wellspring uses',
        blocks: [
          'Apple provides Sign in with Apple. Wellspring uses Google Firebase Authentication for sign-in and Cloud Firestore for account and group data. These services do not receive your data for advertising.',
          'Firebase Authentication uses your IP address and information about the software sending the request to help prevent abuse. It keeps IP logs for a few weeks. After you delete your account, Firebase can take up to 180 days to remove other sign-in data from its live systems and backups.',
        ],
      },
      {
        heading: 'Deleting your data',
        blocks: [
          'Settings > Delete account removes your profile, quiet times and their photos (on the servers, and in the app on the iPhone you delete it from), comments, chat messages, prayer requests, reactions and prayer marks in your current groups, nudges, friendships, blocked list, friend code, username and sign-in account. It also removes your group memberships and the dates you joined and left. A group you own passes to another member, or is deleted if you’re its only member.',
          'Wellspring also tries to revoke its access through Sign in with Apple. If that step fails, your Wellspring account can still be deleted. Check Sign in with Apple under your name in iPhone Settings and remove Wellspring if it is still listed. Your Apple Account is unchanged.',
          'Reactions and “praying” marks on posts in groups you already left can keep your account identifier after your profile is gone. Reports stay so the Wellspring team can act on them. A report keeps both account identifiers, the reason, the date, a reference to the reported item and any text included from it.',
        ],
      },
      {
        heading: 'Children',
        blocks: [`Wellspring isn’t for children under ${MINIMUM_AGE}, and doesn’t knowingly keep their data.`],
      },
      {
        heading: 'Changes and contact',
        blocks: [
          'If this policy changes, we update this page and its date.',
          `Questions about your data? ${contactLine(contact)}`,
        ],
      },
    ],
  };
}

export function legalDoc(slug: LegalSlug, contact: string | null): LegalDoc {
  return slug === 'terms' ? termsOfUse(contact) : privacyPolicy(contact);
}
