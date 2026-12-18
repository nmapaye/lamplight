import type { User } from 'firebase/auth';
import type { Profile } from './backend/types.ts';

/** The month your account was made, in your time zone: the profile's date, else the sign-in's. */
export function memberSince(profile: Profile | null, user: User | null): string | null {
  const made = profile?.createdAt?.toDate() ?? (user?.metadata.creationTime ? new Date(user.metadata.creationTime) : null);
  return made && !Number.isNaN(made.getTime()) ? made.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : null;
}
