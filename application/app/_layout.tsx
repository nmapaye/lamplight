import { useCallback, useEffect, useState } from 'react';
import { Stack, router, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { Newsreader_400Regular, Newsreader_500Medium_Italic, Newsreader_600SemiBold } from '@expo-google-fonts/newsreader';
import { Figtree_400Regular, Figtree_600SemiBold } from '@expo-google-fonts/figtree';
import { useFonts } from 'expo-font';
import { setInvitesReady, takePendingInvite } from '../src/invites.ts';
import { SessionProvider, useSession } from '../src/session.tsx';
import { Sprout } from '../src/Sprout.tsx';
import { uncoverLaunch } from '../src/motion.ts';
import { useBackgroundSync } from '../src/sync.ts';
import { palette, typography } from '../src/theme.ts';
import { Button, Empty, Screen } from '../src/ui.tsx';

// The system launch screen stays up until the Sprout launch screen, which starts from the same
// picture, has drawn over it.
SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ fade: true, duration: 150 });
const hideSystemLaunch = () => SplashScreen.hideAsync().catch(() => undefined);
/** For when the Sprout can't run: the system launch screen goes and the app counts as shown. */
const skipLaunch = () => {
  hideSystemLaunch();
  uncoverLaunch();
};

/** Bound both launch screens so the offline loading message remains visible. */
const SPLASH_WAIT = 4000;

const FONTS = { Newsreader_400Regular, Newsreader_500Medium_Italic, Newsreader_600SemiBold, Figtree_400Regular, Figtree_600SemiBold };

function useReminderTaps(ready: boolean) {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !last) return;
    if (last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    router.push('/check-in');
    Notifications.clearLastNotificationResponse();
  }, [ready, last]);
}

/** Invite links open their screens while you're ready; one kept from before then opens now. */
function usePendingInvites(ready: boolean) {
  useEffect(() => {
    setInvitesReady(ready);
    if (ready) {
      takePendingInvite()
        .then((href) => {
          if (href) router.push(href);
        })
        .catch(() => undefined);
    }
    return () => setInvitesReady(false);
  }, [ready]);
}

function RootStack() {
  const { status } = useSession();
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const fontsReady = fontsLoaded || fontError !== null;
  useBackgroundSync();
  useReminderTaps(status === 'ready');
  usePendingInvites(status === 'ready');

  // The Sprout covers the app until it has loaded and the intro has played, then fades into it.
  const [launching, setLaunching] = useState(true);
  const launched = useCallback(() => {
    uncoverLaunch();
    setLaunching(false);
  }, []);
  useEffect(() => {
    if (!launching) return;
    const timer = setTimeout(() => {
      hideSystemLaunch();
      launched();
    }, SPLASH_WAIT);
    return () => clearTimeout(timer);
  }, [launching, launched]);

  if (!fontsReady) return null;

  const modal = { presentation: 'modal' as const, headerShown: true };
  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          // Headers float over the page, so its glow runs up behind them.
          headerTransparent: true,
          headerTintColor: palette.accent,
          headerTitleStyle: { color: palette.textPrimary, fontFamily: typography.heading.fontFamily, fontSize: typography.heading.fontSize },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: palette.background },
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
          <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Main' }} />
          <Stack.Screen name="group/[id]/index" options={{ title: '' }} />
          <Stack.Screen name="group/[id]/notes" options={{ title: 'Notes' }} />
          <Stack.Screen name="group/[id]/add" options={{ ...modal, title: 'Add members' }} />
          <Stack.Screen name="group/[id]/settings" options={{ title: 'Group settings' }} />
          <Stack.Screen name="group/[id]/chat" options={{ title: 'Chat' }} />
          <Stack.Screen name="group/[id]/week" options={{ title: 'Weekly recap' }} />
          <Stack.Screen name="group/[id]/members" options={{ title: 'Members' }} />
          <Stack.Screen name="group/[id]/prayers" options={{ title: 'Prayer requests' }} />
          <Stack.Screen name="group/[id]/checkin/[cid]" options={{ title: 'Quiet time' }} />
          <Stack.Screen name="person/[uid]" options={{ title: '' }} />
          <Stack.Screen name="check-in" options={{ ...modal, title: 'Today' }} />
          <Stack.Screen name="log-qt" options={{ presentation: 'fullScreenModal', headerShown: true, title: 'Log quiet time' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal', headerShown: false, title: 'Camera', statusBarStyle: 'light' }} />
          <Stack.Screen name="new-group" options={{ ...modal, title: 'New group' }} />
          <Stack.Screen name="join/index" options={{ ...modal, title: 'Join a group' }} />
          <Stack.Screen name="join/[code]" options={{ ...modal, title: 'Join a group' }} />
          <Stack.Screen name="add-friend" options={{ ...modal, title: 'Add a friend' }} />
          <Stack.Screen name="friend/[code]" options={{ ...modal, title: 'Add a friend' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="blocked" options={{ title: 'Blocked people' }} />
          <Stack.Screen name="edit-profile" options={{ title: 'Edit profile' }} />
          <Stack.Screen name="history" options={{ title: 'Reading history' }} />
          <Stack.Screen name="activity" options={{ title: 'Activity' }} />
          <Stack.Screen name="friends" options={{ title: 'Friends' }} />
        </Stack.Protected>
        <Stack.Screen name="scripture" options={{ title: 'Bible' }} />
        <Stack.Screen name="legal/[doc]" options={{ title: '' }} />
      </Stack>
      {launching ? <Sprout ready={status !== 'loading'} onShown={hideSystemLaunch} onDone={launched} /> : null}
    </>
  );
}

/** Shown in place of the app when something in it fails to draw. Try again draws it again. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  // The failure can come before the app has loaded its fonts.
  const [fontsLoaded, fontError] = useFonts(FONTS);
  useEffect(() => {
    skipLaunch();
  }, []);
  if (!fontsLoaded && fontError === null) return null;
  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'center' }}>
      <Empty title="Something went wrong" body="Wellspring couldn’t show this screen.">
        <Button label="Try again" onPress={() => void retry()} />
      </Empty>
    </Screen>
  );
}

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootStack />
    </SessionProvider>
  );
}
