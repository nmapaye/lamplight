import type { Timestamp } from 'firebase/firestore';
import type { DayKey } from '../domain/dates.ts';
import type { Passage } from '../domain/passages.ts';
import { MAX_CHECKIN_PHOTOS, MAX_INLINE_PHOTO_CHARS } from '../domain/photos.ts';
import type { Streak } from '../domain/streaks.ts';

export type Profile = {
  uid: string;
  name: string;
  friendCode: string;
  streak: Streak;
  createdAt?: Timestamp | null;
};

export type Group = {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  inviteCode: string;
  streak: Streak;
  createdAt?: Timestamp | null;
};

/** One person's check-in for one day. A copy lives in each of their groups. */
export type CheckIn = {
  id: string;
  uid: string;
  day: DayKey;
  passage: Passage | null;
  note: string | null;
  /** A small JPEG as base64, or null. */
  photo: string | null;
  /** Up to four small JPEGs as base64, normalized from photo + extraPhotos. */
  photos: string[];
  createdAt: Timestamp | null;
  /** Present on group copies. */
  groupId?: string;
  reactions?: Record<string, string>;
  commentCount?: number;
};

export type CheckInInput = {
  day: DayKey;
  passage: Passage | null;
  note: string | null;
  photo?: string | null;
  photos?: readonly string[];
};

export type Friendship = {
  id: string;
  members: [string, string];
  requester: string;
  status: 'pending' | 'accepted';
  createdAt?: Timestamp | null;
};

export type Comment = { id: string; uid: string; text: string; createdAt: Timestamp | null; replyTo?: string };

export type Message = Omit<Comment, 'replyTo'>;

export const LIMITS = {
  name: 40,
  note: 1000,
  comment: 500,
  message: 1000,
  /** Combined base64 characters across all inline check-in photos. */
  photo: MAX_INLINE_PHOTO_CHARS,
  maxPhotos: MAX_CHECKIN_PHOTOS,
} as const;

export const REACTIONS = ['🙏', '🔥', '❤️', '🙌', '💡'] as const;

/** A readable reason for a failed call, for showing in the app. */
export class AppError extends Error {
  readonly code: string;
  constructor(message: string, code = 'app') {
    super(message);
    this.code = code;
  }
}
