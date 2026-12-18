import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { useLogQt } from '../../src/capture.ts';
import { useSession } from '../../src/session.tsx';
import { CameraOrb, DockFade, OrbTab, OrbTabBar } from '../../src/TabBar.tsx';

export default function TabsLayout() {
  const { incoming } = useSession();
  const logQuietTime = useLogQt();
  return (
    <Tabs>
      <TabSlot />
      <DockFade />
      <TabList asChild>
        <OrbTabBar>
          <TabTrigger name="index" href="/" asChild>
            <OrbTab icon="home" label="Home" />
          </TabTrigger>
          <CameraOrb onPress={logQuietTime} />
          <TabTrigger name="people" href="/people" asChild>
            <OrbTab icon="people" label="People" badge={incoming.length > 0} />
          </TabTrigger>
        </OrbTabBar>
      </TabList>
    </Tabs>
  );
}
