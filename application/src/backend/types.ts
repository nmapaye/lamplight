import type { Timestamp } from 'firebase/firestore';
import type { DayKey } from '../domain/dates.ts';
import type { Role } from '../domain/groups.ts';
import type { Passage } from '../domain/passages.ts';
import type { Plan } from '../domain/plans.ts';
import type { Streak } from '../domain/streaks.ts';
import { hasBlockedLanguage } from '../domain/moderation.ts';

export type Profile = {
  uid: string;
  name: string;
  friendCode: string;
  /** Your unique @handle, apart from your name; null until you choose one. */
  username: string | null;
  streak: Streak;
  /** A small square JPEG as base64, or null for initials. */
  photo: string | null;
  /** A verse you chose to show on your profile. */
  verse: string | null;
  createdAt?: Timestamp | null;
};

export type JoinMode = 'open' | 'approval';

export type Group = {
  id: string;
  name: string;
  description: string;
  photo: string | null;
  ownerId: string;
  inviteCode: string;
  /** open: the code lets anyone in. approval: the code sends a request an admin approves. */
  joinMode: JoinMode;
  plan: Plan | null;
  /** The passage an admin chose for the group to read this week; `week` is the week's first day. */
  weekPassage: { week: DayKey; passage: Passage } | null;
  createdAt?: Timestamp | null;
};

/** Your place in a group, as listed in groups/{gid}/members. Groups have no size limit. */
export type Member = {
  uid: string;
  name: string;
  role: Role;
  via: 'created' | 'code' | 'friend' | 'request';
  joinedAt: Timestamp | null;
};

export type JoinRequest = { uid: string; name: string; createdAt: Timestamp | null };

/**
 * One person's check-in for one day. A copy lives in each group they share it with. Its photos
 * are documents of their own (photos/{0|1|2} under the check-in), so reading check-ins never
 * downloads photos.
 */
export type CheckIn = {
  id: string;
  uid: string;
  day: DayKey;
  passages: Passage[];
  note: string | null;
  /** How many photos it has, up to LIMITS.photos. */
  photoCount: number;
  /**
   * When its newest photos were posted. Others see a photo for LIMITS.photoDays after it was posted;
   * null once the photos have left the server (the poster keeps them on their phone).
   */
  photosPostedAt: Timestamp | null;
  /** Photos kept inside the check-in itself, as base64 JPEG, by builds before photos had their own documents. */
  inlinePhotos: string[];
  createdAt: Timestamp | null;
  /** Present on group copies. */
  groupId?: string;
  reactions?: Record<string, string>;
  commentCount?: number;
};

/** A photo for a check-in, as base64 JPEG. `slot` marks one the check-in already has, in that slot. */
export type PhotoInput = { base64: string; slot?: number };

export type CheckInInput = {
  /** Local guard for Camera Add. Never stored in Firestore. */
  addingTo?: CheckIn | null;
  day: DayKey;
  passages: Passage[];
  note: string | null;
  /** The photos it should have, in order. */
  photos: PhotoInput[];
};

export type Friendship = {
  id: string;
  members: [string, string];
  requester: string;
  status: 'pending' | 'accepted';
  createdAt?: Timestamp | null;
};

export type Comment = { id: string; uid: string; text: string; createdAt: Timestamp | null; replyTo?: string };

export type Message = {
  id: string;
  uid: string;
  text: string;
  photo: string | null;
  reactions: Record<string, string>;
  createdAt: Timestamp | null;
};

export type PrayerStatus = 'open' | 'answered' | 'archived';

export type Prayer = {
  id: string;
  uid: string;
  text: string;
  status: PrayerStatus;
  /** Members praying for it. */
  praying: Record<string, true>;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
};

/** A member's word of encouragement to read today. */
export type Nudge = { id: string; from: string; groupId: string; day: DayKey; createdAt: Timestamp | null };

export const LIMITS = {
  name: 40,
  /** A favorite verse on your profile. */
  verse: 120,
  note: 1000,
  comment: 500,
  message: 1000,
  prayer: 500,
  passages: 6,
  /** Base64 characters per photo: a 900 px JPEG at medium quality is well under this. */
  photo: 300_000,
  /** Photos on one day's check-in. */
  photos: 3,
  /** Days others can see a photo after it was posted. Then it leaves the server. */
  photoDays: 7,
  /** Base64 characters for a profile or group picture (about 160 px square). */
  avatar: 40_000,
  /** People you can block. */
  blocked: 500,
  /** Characters of a reported post kept with the report. */
  reportText: 1000,
} as const;

/** Why someone reports a post or a profile. */
export const REPORT_REASONS = ['offensive', 'harassment', 'spam', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** What a report is about. */
export const REPORT_KINDS = ['message', 'prayer', 'checkin', 'comment', 'profile', 'group'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REACTIONS = ['🙏', '🔥', '❤️', '🙌', '💡'] as const;

/** A readable reason for a failed call, for showing in the app. */
export class AppError extends Error {
  readonly code: string;
  constructor(message: string, code = 'app') {
    super(message);
    this.code = code;
  }
}

/** Refuses text with language Wellspring won't post (see domain/moderation.ts). */
export function refuseBlockedLanguage(...texts: (string | null | undefined)[]): void {
  if (texts.some((text) => hasBlockedLanguage(text))) {
    throw new AppError('That has language Wellspring doesn’t allow. Change it and try again.', 'language');
  }
}

export function isPermissionError(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'permission-denied';
}
