// One quiet time shared with a group, with its comments. Someone else's can be reported, and its
// poster blocked, from the header; long-press a comment to report or delete it or to block who
// wrote it. Quiet times and comments from people you blocked are left out.
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, type TextInputInstance } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { act, confirm } from '../../../../src/act.ts';
import { addComment, deleteComment, toCheckIn, watchComments } from '../../../../src/backend/checkins.ts';
import { AppError, LIMITS, type CheckIn, type Comment } from '../../../../src/backend/types.ts';
import { CheckInCard } from '../../../../src/components.tsx';
import { canManage } from '../../../../src/domain/groups.ts';
import { firstName, useSafety } from '../../../../src/safety.tsx';
import { useReady } from '../../../../src/session.tsx';
import { margin, palette, space } from '../../../../src/theme.ts';
import { Avatar, Button, IconButton, Loading, T, styles } from '../../../../src/ui.tsx';
import { Composer } from '../../../../src/Composer.tsx';

export default function CheckInDetail() {
  const { id, cid } = useLocalSearchParams<{ id: string; cid: string }>();
  const { db, me, today, groups, blocked, nameOf, photoOf, loadProfiles } = useReady();
  const group = groups.find((g) => g.id === id);
  const safety = useSafety();
  const [checkIn, setCheckIn] = useState<CheckIn | null | undefined>(undefined);
  const [comments, setComments] = useState<Comment[]>([]);
  const [replyTo, setReplyTo] = useState<string>();
  const input = useRef<TextInputInstance>(null);

  useEffect(() => {
    if (!id || !cid) return;
    const a = onSnapshot(
      doc(db, 'groups', id, 'checkins', cid),
      (snap) => setCheckIn(snap.exists() ? toCheckIn(snap.id, snap.data()) : null),
      () => setCheckIn(null),
    );
    const b = watchComments(db, id, cid, setComments);
    return () => {
      a();
      b();
    };
  }, [db, id, cid]);

  // Groups have no size limit, so the poster's and commenters' names load here.
  const people = [...new Set([...(checkIn ? [checkIn.uid] : []), ...comments.map((c) => c.uid)])].join(',');
  useEffect(() => {
    if (people) loadProfiles(people.split(','));
  }, [people, loadProfiles]);

  if (checkIn === undefined) return <Loading />;
  if (checkIn === null) {
    return (
      <View style={{ flex: 1, padding: margin, backgroundColor: palette.background }}>
        <T color="textSecondary">This quiet time was taken back by the person who posted it.</T>
      </View>
    );
  }
  if (blocked.has(checkIn.uid)) {
    return (
      <View style={{ flex: 1, padding: margin, gap: space.md, backgroundColor: palette.background }}>
        <T color="textSecondary">You blocked {nameOf(checkIn.uid)}, so their quiet times are hidden.</T>
        <Button label={`Unblock ${firstName(nameOf(checkIn.uid))}`} kind="secondary" onPress={() => void safety.unblock(checkIn.uid)} />
      </View>
    );
  }

  // The rules let the writer, the check-in's owner or an admin delete a comment.
  const admin = group ? canManage({ me, ownerId: group.ownerId, role: group.myRole }) : false;
  const canDelete = (c: Comment) => c.uid === me || checkIn.uid === me || admin;

  const reportComment = (c: Comment) =>
    safety.report({ kind: 'comment', about: c.uid, path: `groups/${id}/checkins/${cid}/comments/${c.id}`, text: c.text });
  const removeComment = (c: Comment) =>
    confirm('Delete comment?', 'It disappears for everyone in the group.', 'Delete', () => act(() => deleteComment(db, id, cid, c.id)));
  const commentMenu = (c: Comment) => {
    const options: { text: string; style?: 'destructive' | 'cancel'; onPress?: () => void }[] = [];
    if (c.uid !== me) {
      options.push({ text: 'Report', onPress: () => reportComment(c) });
      options.push({ text: `Block ${firstName(nameOf(c.uid))}`, style: 'destructive', onPress: () => safety.block(c.uid) });
    }
    if (canDelete(c)) options.push({ text: 'Delete', style: 'destructive', onPress: () => removeComment(c) });
    if (options.length === 0) return;
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Comment', undefined, options);
  };

  const threads = new Map<string, Comment[]>();
  for (const comment of comments.filter((entry) => !blocked.has(entry.uid))) {
    const key = comment.replyTo ?? comment.id;
    const thread = threads.get(key) ?? [];
    thread.push(comment);
    threads.set(key, thread);
  }
  const replying = comments.find((comment) => comment.id === replyTo);
  const renderComment = (c: Comment) => (
    <Pressable
      key={c.id}
      onLongPress={() => commentMenu(c)}
      accessibilityActions={[
        ...(c.uid !== me ? [{ name: 'report', label: 'Report' }, { name: 'block', label: `Block ${firstName(nameOf(c.uid))}` }] : []),
        ...(canDelete(c) ? [{ name: 'delete', label: 'Delete' }] : []),
      ]}
      onAccessibilityAction={(e) => {
        const action = e.nativeEvent.actionName;
        if (action === 'report') reportComment(c);
        else if (action === 'block') safety.block(c.uid);
        else removeComment(c);
      }}
      style={[styles.row, { alignItems: 'flex-start', gap: space.sm, marginLeft: c.replyTo ? space.lg : 0 }]}
    >
      <Pressable accessibilityRole="button" accessibilityLabel={`${nameOf(c.uid)}’s profile`} onPress={() => router.push(`/person/${c.uid}`)}>
        <Avatar name={nameOf(c.uid)} size={30} photo={photoOf(c.uid)} />
      </Pressable>
      <View style={{ flex: 1 }}>
        <T variant="caption" color="textSecondary">{c.uid === me ? 'You' : nameOf(c.uid)}</T>
        <T>{c.text}</T>
        {!c.replyTo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Reply to ${c.uid === me ? 'your comment' : nameOf(c.uid)}`}
            hitSlop={8}
            onPress={() => {
              setReplyTo(c.id);
              input.current?.focus();
            }}
          >
            <T variant="caption" color="accent">Reply</T>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      {checkIn.uid !== me ? (
        <Stack.Screen
          options={{
            headerRight: () => (
              <IconButton
                icon="ellipsis"
                label="Report or block"
                onPress={() => safety.menu({ kind: 'checkin', about: checkIn.uid, path: `groups/${id}/checkins/${cid}`, text: checkIn.note })}
              />
            ),
          }}
        />
      ) : null}
      {safety.sheet}
      <ScrollView contentContainerStyle={{ padding: margin, paddingTop: 0 }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled">
        <CheckInCard db={db} checkIn={checkIn} groupId={id} me={me} today={today} nameOf={nameOf} photoOf={photoOf} showComments={false} />
        <View style={{ marginTop: space.lg, gap: space.md }}>
          {[...threads].map(([idOfThread, entries]) => {
            const root = entries.find((entry) => entry.id === idOfThread);
            return (
              <View key={idOfThread} style={{ gap: space.sm }}>
                {root ? (
                  renderComment(root)
                ) : (
                  <T variant="caption" color="textSecondary">
                    {comments.some((entry) => entry.id === idOfThread) ? 'Comment from someone you blocked' : 'Original comment deleted'}
                  </T>
                )}
                {entries.filter((entry) => entry.replyTo).map(renderComment)}
              </View>
            );
          })}
        </View>
      </ScrollView>
      {replyTo ? (
        <View style={[styles.row, { paddingHorizontal: margin, justifyContent: 'space-between' }]}>
          <T color="textSecondary" style={{ flex: 1 }}>{replying ? `Replying to ${replying.uid === me ? 'your comment' : nameOf(replying.uid)}` : 'Original comment deleted'}</T>
          <Button label="Cancel reply" kind="quiet" onPress={() => setReplyTo(undefined)} />
        </View>
      ) : null}
      <Composer
        inputRef={input}
        placeholder={replyTo ? 'Write a reply' : 'Add a comment'}
        maxLength={LIMITS.comment}
        onSend={async (text) => {
          if (replyTo && !replying) throw new AppError('Cancel the reply to post a new comment.');
          await addComment(db, me, id, cid, text, replyTo);
          setReplyTo((current) => (current === replyTo ? undefined : current));
        }}
      />
    </KeyboardAvoidingView>
  );
}
