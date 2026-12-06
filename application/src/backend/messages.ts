import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { LIMITS, type Message } from './types.ts';

/** The group's thread, for talking through what everyone read. */
export async function sendMessage(db: Firestore, me: string, groupId: string, raw: string): Promise<void> {
  const text = raw.trim().slice(0, LIMITS.message);
  if (!text) return;
  await addDoc(collection(db, 'groups', groupId, 'messages'), { uid: me, text, createdAt: serverTimestamp() });
}

export async function deleteMessage(db: Firestore, groupId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'messages', messageId));
}

export function watchMessages(
  db: Firestore,
  groupId: string,
  onChange: (items: Message[]) => void,
  onError?: (e: Error) => void,
  count = 200,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'messages'), orderBy('createdAt', 'asc'), limitToLast(count)),
    (snap) =>
      onChange(
        snap.docs.map((d) => ({
          id: d.id,
          uid: String(d.data().uid),
          text: String(d.data().text),
          createdAt: d.data().createdAt ?? null,
        })),
      ),
    onError,
  );
}
