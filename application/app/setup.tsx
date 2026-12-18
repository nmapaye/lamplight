import { View } from 'react-native';
import { router } from 'expo-router';
import { Button, Screen, T, Card } from '../src/ui.tsx';
import { space } from '../src/theme.ts';

// Shown only in a build made without application/.env, so a tester sees what to fix.
export default function Setup() {
  return (
    <Screen>
      <T variant="title">Almost ready</T>
      <T color="textSecondary" style={{ marginTop: space.sm }}>
        This build was made without its Firebase settings, so it has nowhere to keep groups and check-ins yet.
      </T>
      <Card>
        <T variant="bodyStrong">To finish setup</T>
        <View style={{ marginTop: space.sm, gap: space.xs }}>
          <T color="textSecondary">1. Follow docs/BACKEND.md to make the Firebase project.</T>
          <T color="textSecondary">2. Copy its settings into application/.env.</T>
          <T color="textSecondary">3. Build again.</T>
        </View>
      </Card>
      <Button label="Read the Bible offline" kind="secondary" onPress={() => router.push('/scripture')} />
    </Screen>
  );
}
