// Settings, in groups: reminders, the camera, the Bible translation, widgets and your account.
// Your name and username are in Edit profile.
import { useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { act, confirm } from '../src/act.ts';
import { deleteAccount, signOut } from '../src/auth.ts';
import { DEFAULT_REMINDER, formatTime, parseTime, timeFromDate, type ReminderPrefs } from '../src/domain/reminders.ts';
import { SUPPORT_EMAIL } from '../src/links.ts';
import { loadReminderPrefs, requestPermission, saveReminderPrefs, scheduleReminders } from '../src/notifications.ts';
import { savePrefs, usePrefs } from '../src/prefs.ts';
import { SCRIPTURE_EDITIONS, type ScriptureEdition } from '../src/scripture.ts';
import { useReady } from '../src/session.tsx';
import { palette, sizes, space } from '../src/theme.ts';
import { Button, Card, Divider, Icon, Row, Screen, SectionTitle, T, ToggleRow, styles } from '../src/ui.tsx';

/** Deletes the account, and says what's left to do if Apple's side couldn't be removed. */
async function removeAccount() {
  const { appleRevoked } = await deleteAccount();
  if (appleRevoked) return;
  Alert.alert(
    'Your account is deleted',
    'Wellspring may still be listed under Sign in with Apple. To remove it, open the Settings app, tap your name, then Sign in with Apple.',
  );
}

export default function Settings() {
  const { user, profile, today, myCheckIns, groups, blocked } = useReady();
  // When the account was made, in your time zone: the profile's date, else the sign-in's.
  const joined = profile?.createdAt?.toDate() ?? (user?.metadata.creationTime ? new Date(user.metadata.creationTime) : null);
  const [prefs, setPrefs] = useState<ReminderPrefs | null>(null);
  const [busy, setBusy] = useState(false);
  const appPrefs = usePrefs();
  const support = SUPPORT_EMAIL;

  useEffect(() => {
    loadReminderPrefs().then(setPrefs).catch(() => setPrefs(DEFAULT_REMINDER));
  }, []);

  const apply = async (next: ReminderPrefs) => {
    if (next.enabled) {
      const ok = await requestPermission();
      if (!ok) {
        Alert.alert('Notifications are off for Wellspring', 'Turn them on in the Settings app to get a daily reminder.', [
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
      <SectionTitle>Reminders</SectionTitle>
      <Card>
        <ToggleRow
          title="Daily reminder"
          subtitle={prefs?.enabled ? `Every day at ${formatTime(prefs.time)}, unless you’ve already logged.` : 'One notification a day, at a time you pick.'}
          value={Boolean(prefs?.enabled)}
          disabled={!prefs}
          onChange={(on) => {
            if (prefs) act(() => apply({ ...prefs, enabled: on }));
          }}
        />
        {prefs?.enabled ? (
          <View style={[styles.row, { justifyContent: 'space-between', minHeight: sizes.touch, marginTop: space.sm }]}>
            <T>Time</T>
            <DateTimePicker
              value={pickerDate}
              mode="time"
              display="compact"
              minuteInterval={5}
              onChange={(_, date) => date && act(() => apply({ ...prefs, time: timeFromDate(date) }))}
              accentColor={palette.accent}
            />
          </View>
        ) : null}
        <Divider />
        <ToggleRow
          title="Weekly recap"
          subtitle="Sunday at 7 PM with your reading total for the previous week."
          value={appPrefs.weeklyRecap}
          onChange={(on) =>
            act(async () => {
              if (on) await requestPermission();
              await savePrefs({ weeklyRecap: on });
            })
          }
        />
      </Card>

      <SectionTitle>Camera</SectionTitle>
      <Card>
        <ToggleRow
          title="Selfie after each photo"
          subtitle="The front camera takes one right after each photo you take."
          value={appPrefs.selfie}
          onChange={(on) => act(() => savePrefs({ selfie: on }))}
        />
      </Card>

      <SectionTitle>Bible</SectionTitle>
      <Card style={{ paddingVertical: space.sm }}>
        {(Object.keys(SCRIPTURE_EDITIONS) as ScriptureEdition[]).map((key, i) => (
          <View key={key}>
            {i > 0 ? <Divider /> : null}
            <Row
              title={SCRIPTURE_EDITIONS[key].title}
              subtitle={SCRIPTURE_EDITIONS[key].abbreviation}
              onPress={() => act(() => savePrefs({ translation: key }))}
              accessibilityLabel={`${SCRIPTURE_EDITIONS[key].title}${key === appPrefs.translation ? ', selected' : ''}`}
              trailing={key === appPrefs.translation ? <Icon name="checkmark" size={18} color="accent" /> : null}
            />
          </View>
        ))}
      </Card>

      <SectionTitle>Widgets</SectionTitle>
      <Card>
        <T>Home Screen and Lock Screen widgets show your streak and who in your groups has read today.</T>
        <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>
          Touch and hold your Home Screen, tap Edit, then Add Widget, and search for Wellspring.
        </T>
      </Card>

      <SectionTitle>Account</SectionTitle>
      <Card style={{ paddingVertical: space.sm }}>
        {profile ? (
          <>
            <Row title="Friend code" trailing={<T variant="code" selectable>{profile.friendCode}</T>} />
            <Divider />
          </>
        ) : null}
        <Row
          title="Blocked people"
          subtitle={blocked.size === 0 ? 'No one' : blocked.size === 1 ? '1 person' : `${blocked.size} people`}
          onPress={() => router.push('/blocked')}
          trailing={<Icon name="chevron.right" size={14} color="iconInactive" />}
        />
        <Divider />
        <Row title="Sign out" onPress={() => act(signOut)} />
      </Card>
      {joined && !Number.isNaN(joined.getTime()) ? (
        <T variant="caption" color="textSecondary" style={{ marginTop: space.sm, paddingHorizontal: space.lg }}>
          {`Member since ${joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}`}
        </T>
      ) : null}

      <SectionTitle>Help and policies</SectionTitle>
      <Card style={{ paddingVertical: space.sm }}>
        {support ? (
          <>
            <Row
              title="Contact us"
              subtitle="Report a problem or ask a question"
              onPress={() => void Linking.openURL(`mailto:${support}`)}
              trailing={<Icon name="arrow.up.right" size={16} color="iconInactive" />}
            />
            <Divider />
          </>
        ) : null}
        <Row title="Terms of Use" onPress={() => router.push('/legal/terms')} trailing={<Icon name="chevron.right" size={14} color="iconInactive" />} />
        <Divider />
        <Row title="Privacy Policy" onPress={() => router.push('/legal/privacy')} trailing={<Icon name="chevron.right" size={14} color="iconInactive" />} />
      </Card>
      <Button
        label="Delete account"
        kind="danger"
        busy={busy}
        onPress={() =>
          confirm(
            'Delete your account?',
            'This removes your profile, quiet times, comments, messages and friends, and takes you out of every group. Apple asks you to sign in once more to confirm.',
            'Delete',
            () => act(removeAccount, setBusy),
          )
        }
        style={{ marginTop: space.lg }}
      />
      <T variant="caption" color="textSecondary" align="center" style={{ marginTop: space.lg }}>
        Wellspring {Constants.expoConfig?.version ?? ''}
      </T>
    </Screen>
  );
}
