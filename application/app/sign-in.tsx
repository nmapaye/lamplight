import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { act } from '../src/act.ts';
import { signInForTesting, signInWithApple } from '../src/auth.ts';
import { isLocalSandbox } from '../src/firebase.ts';
import { useSession } from '../src/session.tsx';
import { SproutMark } from '../src/Sprout.tsx';
import { radius, sizes, space } from '../src/theme.ts';
import { Button, Loading, Screen, T } from '../src/ui.tsx';

export default function SignIn() {
  const { status, setSuggestedName } = useSession();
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
        <SproutMark height={72} />
        <T variant="wordmark" align="center" style={{ marginTop: space.lg }}>Wellspring</T>
        <T color="textSecondary" align="center" style={{ marginTop: space.sm, maxWidth: 300 }}>
          Read the Bible each day with the people you care about, and see each other’s progress as it happens.
        </T>
      </View>
      <View style={{ opacity: busy ? 0.5 : 1 }} pointerEvents={busy ? 'none' : 'auto'}>
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={radius.control}
          style={{ height: sizes.button }}
          onPress={go}
        />
        {isLocalSandbox ? (
          <Button
            label="Sign in as a test person"
            kind="secondary"
            onPress={() => act(() => signInForTesting(), setBusy)}
            style={{ marginTop: space.sm }}
          />
        ) : null}
        <Button label="Read the Bible offline" kind="quiet" onPress={() => router.push('/scripture')} />
        <T variant="caption" color="textSecondary" align="center" style={{ marginTop: space.md }}>
          Your reading shows only to your friends and groups. By continuing, you agree to the{' '}
          <T variant="captionStrong" color="accent" accessibilityRole="link" onPress={() => router.push('/legal/terms')}>
            Terms of Use
          </T>
          , which allow no objectionable content or abuse, and the{' '}
          <T variant="captionStrong" color="accent" accessibilityRole="link" onPress={() => router.push('/legal/privacy')}>
            Privacy Policy
          </T>
          .
        </T>
      </View>
    </Screen>
  );
}
