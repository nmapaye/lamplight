// A person's page. Yours: your face with your leaf streak, your name and when you joined, then
// your numbers, your calendar and groups, and Share profile. Edit profile is the pencil at the
// top; Settings is in the menu under your picture on Home. A friend's: their streak, shared groups
// and recent reading. Anyone else's can be reported or blocked from the header.
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { act, confirm } from './act.ts';
import { recentFriendCheckIns } from './backend/checkins.ts';
import { acceptFriend, removeFriend, requestFriend } from './backend/friends.ts';
import { addMembers, getMember } from './backend/groups.ts';
import { AppError, type CheckIn } from './backend/types.ts';
import { relativeDay } from './domain/dates.ts';
import { canManage } from './domain/groups.ts';
import { formatPassages } from './domain/passages.ts';
import { liveStreak } from './domain/streaks.ts';
import { appInviteMessage } from './links.ts';
import { memberSince } from './memberSince.ts';
import { ProfileStats } from './ProfileStats.tsx';
import { QtCalendar } from './QtCalendar.tsx';
import { StatusAvatar, Streak } from './progress.tsx';
import { firstName, useSafety } from './safety.tsx';
import { useReady } from './session.tsx';
import { space } from './theme.ts';
import { Button, Card, Glass, IconButton, Screen, SectionTitle, T, styles } from './ui.tsx';

const FACE = 112;
const PILL = 32;

/** A large face with its status ring, and the leaf streak on a pill across its lower edge. */
function BigFace({ uid, name, photo, done, streak, personalBest }: { uid: string; name: string; photo: string | null; done: boolean; streak: number; personalBest?: boolean }) {
  return (
    <View style={{ marginBottom: PILL / 2, alignSelf: 'center' }}>
      <StatusAvatar name={name} size={FACE} photo={photo} done={done} />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: -PILL / 2, alignItems: 'center', pointerEvents: 'none' }}>
        <Glass height={PILL} style={{ paddingHorizontal: space.md }}>
          <Streak count={streak} personalBest={personalBest} />
        </Glass>
      </View>
    </View>
  );
}

/** A name under the face, with `since` for your own, then @username. */
function Names({ name, since, username }: { name: string; since?: string | null; username: string | null | undefined }) {
  return (
    <>
      <T variant="title" align="center" style={{ marginTop: space.md }}>{name}</T>
      {since ? <T variant="caption" color="textSecondary" align="center">{`Member since ${since}`}</T> : null}
      {username ? <T color="textSecondary" align="center" selectable>@{username}</T> : null}
    </>
  );
}

/** The top of your own page. */
function MyHeader() {
  const { me, user, profile, todayCheckIn, today, photoOf, myStats } = useReady();
  const name = profile?.name ?? '';
  const streak = liveStreak(profile?.streak, today);
  const since = memberSince(profile, user);
  return (
    <View style={{ alignItems: 'center' }}>
      <BigFace uid={me} name={name} photo={photoOf(me)} done={todayCheckIn !== null} streak={streak} personalBest={streak > 0 && myStats != null && streak >= myStats.longestStreak} />
      <Names name={name} since={since} username={profile?.username} />
    </View>
  );
}

/** Sends your invitation to Wellspring, which also adds you as a friend. */
function ShareProfile() {
  const { profile } = useReady();
  return (
    <Button
      label="Share profile"
      icon="square.and.arrow.up"
      disabled={!profile}
      onPress={() => { if (profile) Share.share({ message: appInviteMessage(profile.friendCode) }).catch(() => undefined); }}
      style={{ marginTop: space.xl }}
    />
  );
}

export function PersonProfile({ uid }: { uid: string }) {
  const { db, me, friends, incoming, outgoing, groups, profiles, memberCounts, blocked, today, nameOf, photoOf, loadProfiles, doneToday } = useReady();
  const safety = useSafety();
  const [recent, setRecent] = useState<CheckIn[]>([]);
  const [memberOf, setMemberOf] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const isMe = uid === me;
  const isFriend = friends.includes(uid);
  const isBlocked = blocked.has(uid);
  const name = nameOf(uid);
  const photo = photoOf(uid);

  useEffect(() => {
    if (!isMe) loadProfiles([uid]);
  }, [uid, isMe, loadProfiles]);

  useEffect(() => {
    if (!isFriend) return;
    recentFriendCheckIns(db, uid, 7).then(setRecent).catch(() => setRecent([]));
  }, [db, uid, isFriend]);

  // One member read per group: which of your groups they are already in.
  const groupKey = groups.map((g) => g.id).join(',');
  useEffect(() => {
    if (isMe) return;
    let live = true;
    const ids = groupKey ? groupKey.split(',') : [];
    Promise.all(ids.map((gid) => getMember(db, gid, uid).then((m) => (m ? gid : null)).catch(() => null)))
      .then((found) => live && setMemberOf(new Set(found.filter((g): g is string => g !== null))))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [db, uid, groupKey, isMe]);

  const busyFor = (key: string) => (b: boolean) => setBusy(b ? key : null);
  const shared = isMe ? groups : memberOf ? groups.filter((g) => memberOf.has(g.id)) : [];
  // Friends load your last 7 check-ins on this page; yours are already on the phone.
  // In a group that approves new members, only admins add people.
  const addable = memberOf
    ? groups.filter((g) => !memberOf.has(g.id) && (g.joinMode === 'open' || canManage({ me, ownerId: g.ownerId, role: g.myRole })))
    : [];
  const add = (groupId: string) =>
    act(async () => {
      const { added } = await addMembers(db, groupId, [{ uid }]);
      if (added.length === 0) throw new AppError(`${name} couldn’t be added. Check that you’re still friends.`);
      setMemberOf((prev) => new Set([...(prev ?? []), groupId]));
    }, busyFor(groupId));

  return (
    <Screen padTop={false}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: isMe
            ? () => <IconButton icon="pencil" label="Edit profile" onPress={() => router.push('/edit-profile')} />
            : () => (
                <IconButton
                  icon="ellipsis"
                  label="Report or block"
                  onPress={() =>
                    safety.menu({
                      kind: 'profile',
                      about: uid,
                      path: `users/${uid}`,
                      text: [name, profiles[uid]?.username ? `@${profiles[uid]?.username}` : null].filter(Boolean).join(' · '),
                    })
                  }
                />
              ),
        }}
      />
      {safety.sheet}
      {isMe ? (
        <MyHeader />
      ) : (
        <View style={{ alignItems: 'center' }}>
          <BigFace uid={uid} name={name} photo={photo} done={doneToday(uid)} streak={liveStreak(profiles[uid]?.streak, today)} />
          <Names name={name} username={profiles[uid]?.username} />
        </View>
      )}

      {isBlocked ? (
        <Card>
          <T color="textSecondary" align="center">You blocked {firstName(name)}. Their posts are hidden, and you can’t be friends until you unblock them.</T>
          <Button label={`Unblock ${firstName(name)}`} kind="secondary" onPress={() => void safety.unblock(uid)} style={{ marginTop: space.md }} />
        </Card>
      ) : null}

      {!isMe && !isFriend && !isBlocked ? (
        <Card>
          {incoming.includes(uid) ? (
            <Button label={`Accept ${name.split(/\s+/)[0]}’s request`} busy={busy === 'f'} onPress={() => act(() => acceptFriend(db, me, uid), busyFor('f'))} />
          ) : outgoing.includes(uid) ? (
            <T color="textSecondary" align="center">Friend request sent. It’s waiting for them to accept.</T>
          ) : (
            <Button label="Add friend" icon="person.badge.plus" busy={busy === 'f'} onPress={() => act(() => requestFriend(db, me, uid), busyFor('f'))} />
          )}
        </Card>
      ) : null}

      {isMe ? <ProfileStats /> : null}
      {isMe ? <QtCalendar style={{ marginTop: space.xl }} /> : null}

      {isFriend ? (
        <>
          <SectionTitle>Add to a group</SectionTitle>
          {addable.length === 0 ? (
            <Card>
              <T color="textSecondary">{groups.length === 0 ? 'Start a group to read together.' : `${name.split(/\s+/)[0]} is in all your groups.`}</T>
              {groups.length === 0 ? <Button label="Start a group" kind="secondary" onPress={() => router.push('/new-group')} style={{ marginTop: space.md }} /> : null}
            </Card>
          ) : (
            <Card>
              {addable.map((g) => (
                <View key={g.id} style={[styles.row, { paddingVertical: space.sm, gap: space.md }]}>
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong" numberOfLines={1}>{g.name}</T>
                    {memberCounts[g.id] !== undefined ? (
                      <T variant="caption" color="textSecondary">{memberCounts[g.id] === 1 ? '1 member' : `${memberCounts[g.id]} members`}</T>
                    ) : null}
                  </View>
                  <Button
                    label="Add"
                    busy={busy === g.id}
                    onPress={() => add(g.id)}
                    style={{ minHeight: 44, paddingHorizontal: space.lg }}
                  />
                </View>
              ))}
            </Card>
          )}
        </>
      ) : null}

      {shared.length > 0 ? (
        <>
          <SectionTitle>{isMe ? 'Your groups' : 'Groups together'}</SectionTitle>
          <Card style={{ paddingVertical: space.sm }}>
            {shared.map((g) => (
              <T key={g.id} variant="bodyStrong" color="accent" style={{ paddingVertical: space.sm }} onPress={() => router.push(`/group/${g.id}`)}>
                {g.name}
              </T>
            ))}
          </Card>
        </>
      ) : null}

      {isFriend ? (
        <>
          <SectionTitle>Recent reading</SectionTitle>
          <Card>
            {recent.length === 0 ? (
              <T color="textSecondary">Their quiet times show here.</T>
            ) : (
              recent.map((c) => (
                <View key={c.id} style={[styles.row, { justifyContent: 'space-between', paddingVertical: space.xs }]}>
                  <T color="textSecondary">{relativeDay(c.day, today)}</T>
                  <T variant="bodyStrong">{c.passages.length ? formatPassages(c.passages) : 'Done'}</T>
                </View>
              ))
            )}
          </Card>
        </>
      ) : null}

      {isFriend ? (
        <>
          <Button
            label="Remove friend"
            kind="danger"
            onPress={() =>
              confirm(`Remove ${name}?`, 'You stay in any groups you share. You can add each other again with your friend codes.', 'Remove', () =>
                act(async () => {
                  await removeFriend(db, me, uid);
                  router.back();
                }),
              )
            }
            style={{ marginTop: space.xl }}
          />
        </>
      ) : null}

      {isMe ? <ShareProfile /> : null}
    </Screen>
  );
}
