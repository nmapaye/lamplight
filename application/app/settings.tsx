import { useEffect, useState } from 'react';
import { Alert, Linking, Switch, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import { act, confirm } from '../src/act.ts';
import { deleteAccount, signOut } from '../src/auth.ts';
import { renameProfile } from '../src/backend/profiles.ts';
import { LIMITS } from '../src/backend/types.ts';
import { DEFAULT_REMINDER, formatTime, parseTime, timeFromDate, type ReminderPrefs } from '../src/domain/reminders.ts';
import { loadReminderPrefs, requestPermission, saveReminderPrefs, scheduleReminders } from '../src/notifications.ts';
import { useReady } from '../src/session.tsx';
import { space } from '../src/theme.ts';
import { Button, Card, Field, Screen, SectionTitle, T, styles, useTheme } from '../src/ui.tsx';

export default function Settings() {
  const { db, me, profile, today, myCheckIns, groups } = useReady();
  const { palette } = useTheme();
  const [name, setName] = useState(profile?.name ?? '');
  const [prefs, setPrefs] = useState<ReminderPrefs | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    loadReminderPrefs().then(setPrefs).catch(() => setPrefs(DEFAULT_REMINDER));
  }, []);

  const apply = async (next: ReminderPrefs) => {
    if (next.enabled) {
      const ok = await requestPermission();
      if (!ok) {
        Alert.alert('Notifications are off for Lamplight', 'Turn them on in the Settings app to get a daily reminder.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
        next = { ...next, enabled: false };
      }
    }
    setPrefs(next);
    await saveReminderPrefs(next);
    await scheduleReminders({
      prefs: next,
      today,
      checkedInDays: new Set(myCheckIns.map((c) => c.day)),
      groupNames: groups.map((g) => g.name),
    });
  };

  const pickerDate = (() => {
    const { hour, minute } = parseTime(prefs?.time ?? DEFAULT_REMINDER.time);
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    return d;
  })();

  return (
    <Screen padTop={false}>
      <SectionTitle>Daily reminder</SectionTitle>
      <Card>
        <View style={[styles.row, { justifyContent: 'space-between' }]}>
          <View style={{ flex: 1, paddingRight: space.md }}>
            <T variant="bodyStrong">Remind me to read</T>
            <T variant="caption" color="inkSoft">
              {prefs?.enabled ? `Every day at ${formatTime(prefs.time)}, unless you’ve already checked in.` : 'One notification a day, at a time you pick.'}
            </T>
          </View>
          <Switch
            value={Boolean(prefs?.enabled)}
            disabled={!prefs}
            onValueChange={(on) => {
              if (prefs) act(() => apply({ ...prefs, enabled: on }));
            }}
            trackColor={{ true: palette.lamp }}
            accessibilityLabel="Daily reminder"
          />
        </View>
        {prefs?.enabled ? (
          <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.md }]}>
            <T>Time</T>
            <DateTimePicker
              value={pickerDate}
              mode="time"
              display="compact"
              minuteInterval={5}
              onChange={(_, date) => date && act(() => apply({ ...prefs, time: timeFromDate(date) }))}
              accentColor={palette.lamp}
            />
          </View>
        ) : null}
      </Card>

      <SectionTitle>Your name</SectionTitle>
      <Field value={name} onChangeText={setName} maxLength={LIMITS.name} returnKeyType="done" />
      <Button
        label="Save name"
        kind="secondary"
        disabled={!name.trim() || name.trim() === profile?.name}
        busy={busy === 'name'}
        onPress={() => act(() => renameProfile(db, me, name), (b) => setBusy(b ? 'name' : null))}
        style={{ marginTop: space.md }}
      />

      <SectionTitle>Widgets</SectionTitle>
      <Card>
        <T>Lamplight has Home Screen and Lock Screen widgets that show your streak and who in your groups has read today.</T>
        <T variant="caption" color="inkSoft" style={{ marginTop: space.sm }}>
          To add one, touch and hold your Home Screen, tap Edit, then Add Widget, and search for Lamplight.
        </T>
      </Card>

      {profile ? (
        <>
          <SectionTitle>Friend code</SectionTitle>
          <Card style={{ alignItems: 'center' }}>
            <T variant="code" selectable>{profile.friendCode}</T>
          </Card>
        </>
      ) : null}

      <View style={{ marginTop: space.xl, gap: space.sm }}>
        <Button label="Sign out" kind="secondary" onPress={() => act(signOut)} />
        <Button
          label="Delete account"
          kind="danger"
          busy={busy === 'delete'}
          onPress={() =>
            confirm(
              'Delete your account?',
              'This removes your profile, check-ins, comments, messages and friends, and takes you out of every group. Apple asks you to sign in once more to confirm.',
              'Delete',
              () => act(deleteAccount, (b) => setBusy(b ? 'delete' : null)),
            )
          }
        />
      </View>
      <T variant="caption" color="inkFaint" align="center" style={{ marginTop: space.xl }}>
        Lamplight {Constants.expoConfig?.version ?? ''}
      </T>
    </Screen>
  );
}
