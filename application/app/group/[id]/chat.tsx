import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../../../src/act.ts';
import { deleteMessage, sendMessage, watchMessages } from '../../../src/backend/messages.ts';
import { LIMITS, type Message } from '../../../src/backend/types.ts';
import { useReady } from '../../../src/session.tsx';
import { margin, radius, space } from '../../../src/theme.ts';
import { Composer } from '../../../src/Composer.tsx';
import { Avatar, T, styles, useTheme } from '../../../src/ui.tsx';

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, nameOf } = useReady();
  const { palette } = useTheme();
  const group = groups.find((g) => g.id === id);
  const [messages, setMessages] = useState<Message[]>([]);
  const list = useRef<FlatList<Message>>(null);

  useEffect(() => {
    if (!id) return;
    return watchMessages(db, id, setMessages);
  }, [db, id]);

  if (!group) return null;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.paper }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={100}>
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: margin, gap: space.md }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
        ListEmptyComponent={<T color="inkSoft" align="center" style={{ marginTop: space.xxl }}>Say hello to {group.name}.</T>}
        renderItem={({ item }) => {
          const mine = item.uid === me;
          return (
            <Pressable
              onLongPress={() => mine && confirm('Delete message?', 'It disappears for everyone in the group.', 'Delete', () => act(() => deleteMessage(db, group.id, item.id)))}
              style={[styles.row, { alignItems: 'flex-end', gap: space.sm, justifyContent: mine ? 'flex-end' : 'flex-start' }]}
            >
              {!mine ? <Avatar uid={item.uid} name={nameOf(item.uid)} size={28} /> : null}
              <View
                style={{
                  maxWidth: '78%',
                  backgroundColor: mine ? palette.lamp : palette.card,
                  borderRadius: radius.md,
                  paddingHorizontal: space.md,
                  paddingVertical: space.sm,
                }}
              >
                {!mine ? <T variant="caption" color="inkSoft">{nameOf(item.uid)}</T> : null}
                <T color={mine ? 'onLamp' : 'ink'}>{item.text}</T>
              </View>
            </Pressable>
          );
        }}
      />
      <Composer placeholder="Message" maxLength={LIMITS.message} onSend={(t) => sendMessage(db, me, group.id, t)} />
    </KeyboardAvoidingView>
  );
}
