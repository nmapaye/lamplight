// Reports of posts, profiles and groups that break the rules. Anyone signed in can send one;
// nobody can read, change or delete them from the app. They're reviewed in the Firebase console.
// Blocking someone files one too, with the reason "blocked", so the team hears about it.
import { addDoc, collection, serverTimestamp, type Firestore } from 'firebase/firestore';
import { LIMITS, type ReportKind, type ReportReason } from './types.ts';

export type ReportTarget = {
  kind: ReportKind;
  /** Whose post or profile it is. */
  about: string;
  /** The document's path, such as groups/{gid}/messages/{mid}, so a reviewer can find it. */
  path: string;
  /** The post's words, kept with the report in case the post is deleted. */
  text?: string | null;
};

export async function sendReport(db: Firestore, me: string, target: ReportTarget, reason: ReportReason): Promise<void> {
  await addDoc(collection(db, 'reports'), {
    reporter: me,
    kind: target.kind,
    about: target.about,
    path: target.path,
    reason,
    text: (target.text ?? '').slice(0, LIMITS.reportText),
    createdAt: serverTimestamp(),
  });
}

/** Tells the team you blocked `other`: a report about their profile with the reason "blocked". */
export async function recordBlock(db: Firestore, me: string, other: string): Promise<void> {
  await addDoc(collection(db, 'reports'), {
    reporter: me,
    kind: 'profile',
    about: other,
    path: `users/${other}`,
    reason: 'blocked',
    text: '',
    createdAt: serverTimestamp(),
  });
}
