// The Terms of Use or the Privacy Policy, from src/legal.ts. Open before and after sign-in.
import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { legalDoc, type LegalSlug } from '../../src/legal.ts';
import { SUPPORT_EMAIL } from '../../src/links.ts';
import { space } from '../../src/theme.ts';
import { Screen, T } from '../../src/ui.tsx';

export default function LegalPage() {
  const { doc: slug } = useLocalSearchParams<{ doc: string }>();
  const doc = legalDoc((slug === 'terms' ? 'terms' : 'privacy') satisfies LegalSlug, SUPPORT_EMAIL);

  return (
    <Screen padTop={false}>
      <Stack.Screen options={{ title: doc.title }} />
      <T variant="caption" color="textSecondary" style={{ marginTop: space.xs }}>Updated {doc.updated}</T>
      <T style={{ marginTop: space.md }}>{doc.intro}</T>
      {doc.sections.map((section) => (
        <View key={section.heading} style={{ marginTop: space.xl, gap: space.sm }}>
          <T variant="heading" accessibilityRole="header">{section.heading}</T>
          {section.blocks.map((block, i) =>
            typeof block === 'string' ? (
              <T key={i}>{block}</T>
            ) : (
              <View key={i} style={{ gap: space.xs }}>
                {block.map((item) => (
                  <View key={item} style={{ flexDirection: 'row', gap: space.sm }}>
                    <T color="textSecondary">•</T>
                    <T style={{ flex: 1 }}>{item}</T>
                  </View>
                ))}
              </View>
            ),
          )}
        </View>
      ))}
    </Screen>
  );
}
