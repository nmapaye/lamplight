import { collection, deleteDoc, doc, getDocs, query, where, type Firestore } from 'firebase/firestore';
import { deleteComment } from './checkins.ts';
import { getMyGroups, leaveGroup } from './groups.ts';
import { getProfile } from './profiles.ts';

/**
 * Deletes everything of yours: your check-ins (yours and the group copies), your comments
 * and chat messages, your place in each group, your friendships, your friend code and your profile. The sign-in account itself
 * is deleted by the caller afterwards.
 */
export async function deleteMyData(db: Firestore, me: string): Promise<void> {
  const groups = await getMyGroups(db, me);
  for (const g of groups) {
    const all = await getDocs(collection(db, 'groups', g.id, 'checkins'));
    for (const c of all.docs) {
      if (Number(c.data().commentCount ?? 0) === 0 || c.data().uid === me) continue;
      const comments = await getDocs(query(collection(c.ref, 'comments'), where('uid', '==', me)));
      for (const m of comments.docs) await deleteComment(db, g.id, c.id, m.id);
    }
    const messages = await getDocs(query(collection(db, 'groups', g.id, 'messages'), where('uid', '==', me)));
    for (const m of messages.docs) await deleteDoc(m.ref);
    const mine = await getDocs(query(collection(db, 'groups', g.id, 'checkins'), where('uid', '==', me)));
    for (const d of mine.docs) await deleteDoc(d.ref);
    await leaveGroup(db, me, g.id);
  }
  const own = await getDocs(collection(db, 'users', me, 'checkins'));
  for (const d of own.docs) await deleteDoc(d.ref);
  const friendships = await getDocs(query(collection(db, 'friendships'), where('members', 'array-contains', me)));
  for (const d of friendships.docs) await deleteDoc(d.ref);
  const profile = await getProfile(db, me);
  if (profile?.friendCode) await deleteDoc(doc(db, 'friendCodes', profile.friendCode));
  await deleteDoc(doc(db, 'users', me));
}
