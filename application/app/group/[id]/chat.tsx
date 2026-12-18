// The group chat: text and photos, with one reaction per person on each message. Long-press a
// message to react, to report or block whoever sent it, or to delete it if it's yours or you're an
// admin. Tapping someone's face opens their profile.
// Messages from people you blocked are left out. Only the newest messages are watched; "Show
// earlier messages" widens the window a page at a time.
import { useEffect, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { act, confirm } from '../../../src/act.ts';
import { MESSAGE_PAGE, deleteMessage, reactToMessage, sendMessage, watchMessages } from '../../../src/backend/messages.ts';
import { LIMITS, REACTIONS, type Message } from '../../../src/backend/types.ts';
import { ReactionPicker } from '../../../src/components.tsx';
import { canManage } from '../../../src/domain/groups.ts';
import { firstName, useSafety } from '../../../src/safety.tsx';
import { useReady } from '../../../src/session.tsx';
import { margin, palette, radius, space } from '../../../src/theme.ts';
import { Composer } from '../../../src/Composer.tsx';
import { Avatar, Button, Loading, T, styles } from '../../../src/ui.tsx';

const AVATAR = 28;

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, blocked, nameOf, photoOf, loadProfiles } = useReady();
  const group = groups.find((g) => g.id === id);
  const safety = useSafety();
  const [count, setCount] = useState(MESSAGE_PAGE);
  const [messages, setMessages] = useState<Message[] | null>(null);
  // The message whose reaction picker is showing.
  const [picking, setPicking] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    return watchMessages(db, id, setMessages, () => setMessages([]), count);
  }, [db, id, count]);

  // Groups have no size limit, so writers' names load as their messages show.
  const authors = [...new Set((messages ?? []).map((m) => m.uid))].join(',');
  useEffect(() => {
    if (authors) loadProfiles(authors.split(','));
  }, [authors, loadProfiles]);

  if (!group) return null;
  if (messages === null) return <Loading />;

  const admin = canManage({ me, ownerId: group.ownerId, role: group.myRole });
  // Inverted, so the newest message sits at the bottom and earlier pages load above it.
  const newestFirst = messages.filter((m) => !blocked.has(m.uid)).reverse();

  const react = (m: Message, emoji: string | null) => {
    setPicking(null);
    void act(() => reactToMessage(db, me, group.id, m.id, emoji));
  };
  const report = (m: Message) => {
    setPicking(null);
    safety.report({ kind: 'message', about: m.uid, path: `groups/${group.id}/messages/${m.id}`, text: m.text });
  };
  const remove = (m: Message) =>
    confirm('Delete message?', 'It disappears for everyone in the group.', 'Delete', () => {
      setPicking(null);
      void act(() => deleteMessage(db, group.id, m.id));
    });

  const renderMessage = (m: Message) => {
    const mine = m.uid === me;
    const name = nameOf(m.uid);
    const canDelete = mine || admin;
    const open = picking === m.id;
    const myReaction = m.reactions[me] ?? null;
    const tally = REACTIONS.map((emoji) => ({ emoji, count: Object.values(m.reactions).filter((r) => r === emoji).length })).filter(
      (r) => r.count > 0,
    );
    const below = { alignSelf: mine ? 'flex-end' : 'flex-start', marginLeft: mine ? 0 : AVATAR + space.sm } as const;
    return (
      <View style={{ gap: space.xs }}>
        <Pressable
          onLongPress={() => {
            Haptics.selectionAsync().catch(() => undefined);
            setPicking(open ? null : m.id);
          }}
          onPress={open ? () => setPicking(null) : undefined}
          accessibilityActions={[
            { name: 'react', label: 'React' },
            ...(mine ? [] : [{ name: 'report', label: 'Report' }, { name: 'block', label: `Block ${firstName(name)}` }]),
            ...(canDelete ? [{ name: 'delete', label: 'Delete' }] : []),
          ]}
          onAccessibilityAction={(e) => {
            const action = e.nativeEvent.actionName;
            if (action === 'delete') remove(m);
            else if (action === 'report') report(m);
            else if (action === 'block') safety.block(m.uid);
            else setPicking(m.id);
          }}
          style={[styles.row, { alignItems: 'flex-end', gap: space.sm, justifyContent: mine ? 'flex-end' : 'flex-start' }]}
        >
          {!mine ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${name}’s profile`} onPress={() => router.push(`/person/${m.uid}`)}>
              <Avatar name={name} size={AVATAR} photo={photoOf(m.uid)} />
            </Pressable>
          ) : null}
          <View
            style={{
              // A photo needs a set width; text alone sizes the bubble.
              ...(m.photo ? { width: '72%' } : { maxWidth: '78%' }),
              gap: space.xs,
              backgroundColor: mine ? palette.accent : palette.card,
              borderRadius: radius.card,
              paddingHorizontal: m.photo ? space.xs : space.md,
              paddingVertical: m.photo ? space.xs : space.sm,
            }}
          >
            {!mine ? <T variant="caption" color="textSecondary" style={m.photo ? { paddingHorizontal: space.sm } : null}>{name}</T> : null}
            {m.photo ? (
              <Image
                accessibilityLabel={mine ? 'Your photo' : `Photo from ${name}`}
                source={{ uri: `data:image/jpeg;base64,${m.photo}` }}
                style={{ width: '100%', aspectRatio: 1, borderRadius: radius.control }}
                resizeMode="cover"
              />
            ) : null}
            {m.text ? (
              <T color={mine ? 'onAccent' : 'textPrimary'} style={m.photo ? { paddingHorizontal: space.sm, paddingBottom: space.xs } : null}>
                {m.text}
              </T>
            ) : null}
          </View>
        </Pressable>
        {open ? (
          <View style={[below, { gap: space.xs, alignItems: mine ? 'flex-end' : 'flex-start' }]}>
            <ReactionPicker reactions={m.reactions} me={me} onPick={(emoji) => react(m, emoji)} />
            {!mine ? <Button label="Report message" kind="quiet" onPress={() => report(m)} /> : null}
            {!mine ? <Button label={`Block ${firstName(name)}`} kind="danger" onPress={() => { setPicking(null); safety.block(m.uid); }} /> : null}
            {canDelete ? <Button label="Delete message" kind="danger" onPress={() => remove(m)} /> : null}
          </View>
        ) : tally.length > 0 ? (
          <View style={[below, styles.row, { gap: space.xs, flexWrap: 'wrap' }]}>
            {tally.map(({ emoji, count: n }) => {
              const selected = myReaction === emoji;
              return (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`${emoji} ${n}`}
                  accessibilityState={{ selected }}
                  hitSlop={4}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => undefined);
                    react(m, selected ? null : emoji);
                  }}
                  style={[
                    styles.row,
                    { gap: 3, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.round, backgroundColor: selected ? palette.accent : palette.track },
                  ]}
                >
                  <T variant="caption">{emoji}</T>
                  <T variant="caption" color={selected ? 'onAccent' : 'textSecondary'}>{n}</T>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <FlatList
        inverted
        data={newestFirst}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: margin, gap: space.md }}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<T color="textSecondary" align="center" style={{ marginTop: space.xxl }}>Say hello to {group.name}.</T>}
        // Inverted, so the footer shows above the oldest message.
        ListFooterComponent={
          messages.length >= count ? (
            <Button label="Show earlier messages" kind="quiet" onPress={() => setCount((c) => c + MESSAGE_PAGE)} />
          ) : undefined
        }
        renderItem={({ item }) => renderMessage(item)}
      />
      <Composer photos placeholder="Message" maxLength={LIMITS.message} onSend={(text, photo) => sendMessage(db, me, group.id, text, photo)} />
      {safety.sheet}
    </KeyboardAvoidingView>
  );
}
