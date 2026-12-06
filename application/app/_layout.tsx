import { useEffect } from 'react';
import { Stack, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from '../src/session.tsx';
import { useBackgroundSync } from '../src/sync.ts';
import { useTheme } from '../src/ui.tsx';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function useReminderTaps(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last) return;
    if (last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    router.push('/check-in');
    Notifications.clearLastNotificationResponse();
  }, [ready, last]);
}

function RootStack() {
  const { status } = useSession();
  const { palette, isDark } = useTheme();
  useBackgroundSync();
  useReminderTaps(status === 'ready');

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => undefined);
  }, [status]);

  const modal = { presentation: 'modal' as const, headerShown: true };
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTintColor: palette.lampText,
          headerStyle: { backgroundColor: palette.paper },
          headerTitleStyle: { color: palette.ink },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: palette.paper },
        }}
      >
        <Stack.Protected guard={status === 'unconfigured'}>
          <Stack.Screen name="setup" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'signedOut' || status === 'loading'}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'needsName'}>
          <Stack.Screen name="welcome" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'ready'}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Today' }} />
          <Stack.Screen name="group/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="group/[id]/add" options={{ ...modal, title: 'Add members' }} />
          <Stack.Screen name="group/[id]/settings" options={{ title: 'Group settings' }} />
          <Stack.Screen name="group/[id]/chat" options={{ title: 'Chat' }} />
          <Stack.Screen name="group/[id]/week" options={{ title: 'Weekly recap' }} />
          <Stack.Screen name="group/[id]/checkin/[cid]" options={{ title: 'Check-in' }} />
          <Stack.Screen name="person/[uid]" options={{ title: '' }} />
          <Stack.Screen name="check-in" options={{ ...modal, title: 'Check in' }} />
          <Stack.Screen name="new-group" options={{ ...modal, title: 'New group' }} />
          <Stack.Screen name="join/index" options={{ ...modal, title: 'Join a group' }} />
          <Stack.Screen name="join/[code]" options={{ ...modal, title: 'Join a group' }} />
          <Stack.Screen name="add-friend" options={{ ...modal, title: 'Add a friend' }} />
          <Stack.Screen name="friend/[code]" options={{ ...modal, title: 'Add a friend' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="history" options={{ title: 'Reading history' }} />
        </Stack.Protected>
        <Stack.Screen name="scripture" options={{ title: 'Bible' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootStack />
    </SessionProvider>
  );
}
