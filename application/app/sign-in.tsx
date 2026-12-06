import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { act } from '../src/act.ts';
import { signInWithApple } from '../src/auth.ts';
import { useSession } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Icon, Loading, Screen, T, useTheme } from '../src/ui.tsx';

export default function SignIn() {
  const { status, setSuggestedName } = useSession();
  const { isDark } = useTheme();
  const [busy, setBusy] = useState(false);
  if (status === 'loading') return <Loading />;

  const go = () =>
    act(async () => {
      const result = await signInWithApple();
      setSuggestedName(result.suggestedName);
    }, setBusy);

  return (
    <Screen scroll={false} contentStyle={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <Icon name="flame.fill" size={64} color="lamp" />
        <T variant="title" align="center" style={{ marginTop: space.lg }}>Lamplight</T>
        <T color="inkSoft" align="center" style={{ marginTop: space.sm, maxWidth: 300 }}>
          Read the Bible each day with the people you care about, and see each other’s progress as it happens.
        </T>
      </View>
      <View style={{ opacity: busy ? 0.5 : 1 }} pointerEvents={busy ? 'none' : 'auto'}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={isDark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={25}
          style={{ height: 50 }}
          onPress={go}
        />
        <Button label="Read the Bible offline" kind="quiet" onPress={() => router.push('/scripture')} />
        <T variant="caption" color="inkFaint" align="center" style={{ marginTop: space.md }}>
          Your name and reading show only to your friends and groups.
        </T>
      </View>
    </Screen>
  );
}
