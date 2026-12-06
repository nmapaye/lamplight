import { NativeTabs } from 'expo-router/native-tabs';
import { useSession } from '../../src/session.tsx';
import { useTheme } from '../../src/ui.tsx';

export default function TabsLayout() {
  const { palette } = useTheme();
  const { incoming } = useSession();
  return (
    <NativeTabs tintColor={palette.lampText}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'book', selected: 'book.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="people">
        <NativeTabs.Trigger.Label>People</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} />
        {incoming.length > 0 ? <NativeTabs.Trigger.Badge>{String(incoming.length)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity">
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bell', selected: 'bell.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
