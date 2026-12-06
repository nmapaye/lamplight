// Everything the screens share: who is signed in, their profile, groups, friends,
// recent check-ins, today's check-ins in each group, and a cache of names.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot, type Firestore } from 'firebase/firestore';
import { watchGroupCheckIns, watchMyCheckIns } from './backend/checkins.ts';
import { sortFriendships, watchFriendships } from './backend/friends.ts';
import { watchMyGroups } from './backend/groups.ts';
import { getProfiles, toProfile } from './backend/profiles.ts';
import type { CheckIn, Friendship, Group, Profile } from './backend/types.ts';
import { addDays, dayKey, type DayKey } from './domain/dates.ts';
import { firebase, isConfigured } from './firebase.ts';

export type SessionStatus = 'unconfigured' | 'loading' | 'signedOut' | 'needsName' | 'ready';

type SessionValue = {
  status: SessionStatus;
  db: Firestore | null;
  user: User | null;
  me: string;
  profile: Profile | null;
  today: DayKey;
  groups: Group[];
  friendships: Friendship[];
  friends: string[];
  incoming: string[];
  outgoing: string[];
  /** Your check-ins for the last 60 days, newest first. */
  myCheckIns: CheckIn[];
  todayCheckIn: CheckIn | null;
  /** Today's check-ins in each of your groups, by group id. */
  groupToday: Record<string, CheckIn[]>;
  profiles: Record<string, Profile>;
  nameOf: (uid: string) => string;
  loadProfiles: (uids: readonly string[]) => void;
  suggestedName: string | null;
  setSuggestedName: (name: string | null) => void;
};

const Ctx = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(Ctx);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}

/** The database and your uid, for screens that only show once you are signed in. */
export function useReady() {
  const s = useSession();
  if (!s.db || !s.user) throw new Error('useReady before sign-in');
  return { ...s, db: s.db, me: s.user.uid };
}

function useToday(): DayKey {
  const [today, setToday] = useState(dayKey());
  useEffect(() => {
    const check = () => setToday((prev) => (prev === dayKey() ? prev : dayKey()));
    const timer = setInterval(check, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
  return today;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const today = useToday();
  const db = isConfigured ? firebase().db : null;
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [groups, setGroups] = useState<Group[]>([]);
  const [friendships, setFriendships] = useState<Friendship[]>([]);
  const [myCheckIns, setMyCheckIns] = useState<CheckIn[]>([]);
  const [groupToday, setGroupToday] = useState<Record<string, CheckIn[]>>({});
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [suggestedName, setSuggestedName] = useState<string | null>(null);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!isConfigured) return;
    return onAuthStateChanged(firebase().auth, (u) => {
      setUser(u);
      if (!u) {
        setProfile(undefined);
        setGroups([]);
        setFriendships([]);
        setMyCheckIns([]);
        setGroupToday({});
        setProfiles({});
        requested.current.clear();
      }
    });
  }, []);

  const me = user?.uid ?? '';

  useEffect(() => {
    if (!db || !me) return;
    return onSnapshot(
      doc(db, 'users', me),
      (snap) => setProfile(snap.exists() ? toProfile(snap.id, snap.data()) : null),
      () => setProfile(null),
    );
  }, [db, me]);

  const hasProfile = Boolean(profile);
  useEffect(() => {
    if (!db || !me || !hasProfile) return;
    const subs = [
      watchMyGroups(db, me, setGroups),
      watchFriendships(db, me, setFriendships),
      watchMyCheckIns(db, me, addDays(today, -60), setMyCheckIns),
    ];
    return () => subs.forEach((u) => u());
  }, [db, me, hasProfile, today]);

  const groupKey = groups.map((g) => g.id).join(',');
  useEffect(() => {
    if (!db || !groupKey) return;
    const ids = groupKey.split(',');
    const subs = ids.map((gid) =>
      watchGroupCheckIns(db, gid, today, (items) =>
        setGroupToday((prev) => ({ ...prev, [gid]: items.filter((c) => c.day === today) })),
      ),
    );
    return () => subs.forEach((u) => u());
  }, [db, groupKey, today]);

  const loadProfiles = useCallback(
    (uids: readonly string[]) => {
      if (!db) return;
      const missing = uids.filter((u) => u && !requested.current.has(u));
      if (missing.length === 0) return;
      missing.forEach((u) => requested.current.add(u));
      getProfiles(db, missing)
        .then((found) => setProfiles((prev) => ({ ...prev, ...found })))
        .catch(() => missing.forEach((u) => requested.current.delete(u)));
    },
    [db],
  );

  const sorted = useMemo(() => sortFriendships(friendships, me), [friendships, me]);

  useEffect(() => {
    const everyone = new Set<string>();
    groups.forEach((g) => g.memberIds.forEach((u) => everyone.add(u)));
    [...sorted.friends, ...sorted.incoming, ...sorted.outgoing].forEach((u) => everyone.add(u));
    everyone.delete(me);
    loadProfiles([...everyone]);
  }, [groups, sorted, me, loadProfiles]);

  const nameOf = useCallback(
    (uid: string) => {
      if (uid === me && profile) return profile.name;
      return profiles[uid]?.name ?? 'Someone';
    },
    [me, profile, profiles],
  );

  let status: SessionStatus;
  if (!isConfigured) status = 'unconfigured';
  else if (user === undefined) status = 'loading';
  else if (user === null) status = 'signedOut';
  else if (profile === undefined) status = 'loading';
  else if (profile === null) status = 'needsName';
  else status = 'ready';

  const value: SessionValue = {
    status,
    db,
    user: user ?? null,
    me,
    profile: profile ?? null,
    today,
    groups,
    friendships,
    friends: sorted.friends,
    incoming: sorted.incoming,
    outgoing: sorted.outgoing,
    myCheckIns,
    todayCheckIn: myCheckIns.find((c) => c.day === today) ?? null,
    groupToday: Object.fromEntries(groups.map((g) => [g.id, (groupToday[g.id] ?? []).filter((c) => c.day === today)])),
    profiles,
    nameOf,
    loadProfiles,
    suggestedName,
    setSuggestedName,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
