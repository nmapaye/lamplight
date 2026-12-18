import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDocsFromServer,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import { AppError, LIMITS, refuseBlockedLanguage, type Message } from './types.ts';

/**
 * How many of the newest messages the chat watches at first, and how many more each "earlier"
 * step adds. A message can carry a photo of up to 400 KB, so the window stays small.
 */
export const MESSAGE_PAGE = 50;

export function toMessage(id: string, data: Record<string, unknown>): Message {
  const reactions = data.reactions && typeof data.reactions === 'object' ? (data.reactions as Record<string, string>) : {};
  return {
    id,
    uid: String(data.uid ?? ''),
    text: typeof data.text === 'string' ? data.text : '',
    photo: typeof data.photo === 'string' ? data.photo : null,
    // Messages from the first build have no reactions field.
    reactions,
    createdAt: (data.createdAt as Message['createdAt']) ?? null,
  };
}

/** The group's thread, for talking through what everyone read. A message has text, a photo or both. */
export async function sendMessage(
  db: Firestore,
  me: string,
  groupId: string,
  raw: string,
  photo: string | null = null,
): Promise<void> {
  const text = raw.trim().slice(0, LIMITS.message);
  if (!text && !photo) return;
  if (photo && photo.length > LIMITS.photo) throw new AppError('That photo is too large. Try another.');
  refuseBlockedLanguage(text);
  // Exactly the fields the rules accept: no extra keys, reactions start empty.
  await addDoc(collection(db, 'groups', groupId, 'messages'), {
    uid: me,
    text,
    photo: photo || null,
    reactions: {},
    createdAt: serverTimestamp(),
  });
}

/** Sets your reaction on a message, or clears it with null. One reaction per person. */
export async function reactToMessage(db: Firestore, me: string, groupId: string, messageId: string, emoji: string | null) {
  await updateDoc(doc(db, 'groups', groupId, 'messages', messageId), { [`reactions.${me}`]: emoji ?? deleteField() });
}

/** The writer or a group admin can delete a message. */
export async function deleteMessage(db: Firestore, groupId: string, messageId: string): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'messages', messageId));
}

/** The newest `count` messages, oldest first. */
export function watchMessages(
  db: Firestore,
  groupId: string,
  onChange: (items: Message[]) => void,
  onError?: (e: Error) => void,
  count = MESSAGE_PAGE,
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'groups', groupId, 'messages'), orderBy('createdAt', 'asc'), limitToLast(count)),
    (snap) => onChange(snap.docs.map((d) => toMessage(d.id, d.data()))),
    onError,
  );
}

export async function myMessages(db: Firestore, me: string, groupId: string) {
  return getDocsFromServer(query(collection(db, 'groups', groupId, 'messages'), where('uid', '==', me)));
}

/** Every message you sent, in any group, also ones you left or were removed from. */
export function allMyMessages(db: Firestore, me: string) {
  return query(collectionGroup(db, 'messages'), where('uid', '==', me));
}
