import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { act, confirm } from '../../../src/act.ts';
import { deleteGroup, leaveGroup, newInviteCode, updateGroup, type MyGroup } from '../../../src/backend/groups.ts';
import { canManage, MAX_GROUP_DESCRIPTION, MAX_GROUP_NAME } from '../../../src/domain/groups.ts';
import { findBook } from '../../../src/domain/passages.ts';
import { PLAN_PRESETS, planEndDay, planFromPreset, type Plan } from '../../../src/domain/plans.ts';
import { shortDate } from '../../../src/domain/dates.ts';
import { pickAvatar } from '../../../src/photo.ts';
import { useSafety } from '../../../src/safety.tsx';
import { GroupAvatar } from '../../../src/progress.tsx';
import { useReady } from '../../../src/session.tsx';
import { space } from '../../../src/theme.ts';
import { Button, Card, Field, Icon, Row, Screen, SectionTitle, Segmented, T, styles } from '../../../src/ui.tsx';

export default function GroupSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { db, me, groups, memberCounts } = useReady();
  const group = groups.find((g) => g.id === id);
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const safety = useSafety();
  if (!group) return null;
  const owner = group.ownerId === me;
  const admin = canManage({ me, ownerId: group.ownerId, role: group.myRole });
  const count = memberCounts[group.id] ?? 0;
  const busyFor = (key: string) => (b: boolean) => setBusy(b ? key : null);
  const save = (key: string, changes: Parameters<typeof updateGroup>[2]) => act(() => updateGroup(db, group, changes), busyFor(key));
  const detailsChanged = name.trim() !== group.name || description.trim() !== group.description;

  const leave = () =>
    confirm(
      `Leave ${group.name}?`,
      owner && count > 1
        ? 'An admin takes over as owner, or the longest-standing member if there are no other admins. Your past quiet times stay in the group.'
        : count <= 1
          ? 'You’re the last member, so leaving closes the group.'
          : 'Your past quiet times stay in the group.',
      'Leave',
      () =>
        act(async () => {
          await leaveGroup(db, me, group);
          router.navigate('/');
        }, busyFor('leave')),
    );

  const changePhoto = () =>
    act(async () => {
      const photo = await pickAvatar();
      if (photo) await updateGroup(db, group, { photo });
    }, busyFor('photo'));

  return (
    <Screen padTop={false}>
      {safety.sheet}
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <GroupAvatar id={group.id} name={group.name} photo={group.photo} size={84} />
        {admin ? (
          <View style={[styles.row, { gap: space.sm }]}>
            <Button label={group.photo ? 'Change picture' : 'Add a picture'} kind="quiet" busy={busy === 'photo'} onPress={changePhoto} />
            {group.photo ? <Button label="Remove" kind="quiet" onPress={() => save('photo', { photo: null })} /> : null}
          </View>
        ) : null}
      </View>

      {admin ? (
        <>
          <Field label="Group name" value={name} onChangeText={setName} maxLength={MAX_GROUP_NAME} returnKeyType="done" />
          <Field
            label="About this group"
            value={description}
            onChangeText={setDescription}
            maxLength={MAX_GROUP_DESCRIPTION}
            multiline
            placeholder="What you’re reading, who it’s for, when you meet"
          />
          <Button
            label="Save details"
            kind="secondary"
            disabled={!name.trim() || !detailsChanged}
            busy={busy === 'details'}
            onPress={() => save('details', { name, description })}
            style={{ marginTop: space.md }}
          />

          <SectionTitle>Who can join</SectionTitle>
          <Card>
            <Segmented
              value={group.joinMode}
              options={[
                { value: 'open', label: 'Anyone with the code' },
                { value: 'approval', label: 'Admins approve' },
              ]}
              onChange={(joinMode) => save('join', { joinMode })}
            />
            <T variant="caption" color="textSecondary" style={{ marginTop: space.sm }}>
              {group.joinMode === 'open'
                ? 'People who open the invite link join right away. Good for a challenge you share widely.'
                : 'People who open the invite link send a request, and any admin can let them in.'}
            </T>
          </Card>

          <SectionTitle>Reading plan</SectionTitle>
          <PlanPicker group={group} busy={busy === 'plan'} onPick={(plan) => save('plan', { plan })} />
        </>
      ) : (
        <>
          <T variant="heading" style={{ marginTop: space.md }}>{group.name}</T>
          {group.description ? <T color="textSecondary" style={{ marginTop: space.xs }}>{group.description}</T> : null}
        </>
      )}

      <SectionTitle>Invite code</SectionTitle>
      <Card style={{ alignItems: 'center' }}>
        <T variant="code" selectable>{group.inviteCode}</T>
        {admin ? (
          <>
            <T variant="caption" color="textSecondary" align="center" style={{ marginTop: space.sm }}>
              A new code replaces this one, and links with the old code stop working.
            </T>
            <Button label="Make a new code" kind="quiet" busy={busy === 'code'} onPress={() => act(() => newInviteCode(db, group), busyFor('code'))} />
          </>
        ) : null}
      </Card>

      <SectionTitle>Members</SectionTitle>
      <Card>
        <Row
          leading={<Icon name="person.3" />}
          title={`${count} ${count === 1 ? 'member' : 'members'}`}
          subtitle={admin ? 'Search, make admins, remove or hand over the group' : 'Search and see who’s read today'}
          trailing={<Icon name="chevron.right" color="textSecondary" size={14} />}
          onPress={() => router.push(`/group/${group.id}/members`)}
        />
      </Card>

      <View style={{ marginTop: space.xl, gap: space.sm }}>
        {owner ? null : (
          <Button
            label="Report this group"
            kind="quiet"
            onPress={() =>
              safety.report({
                kind: 'group',
                about: group.ownerId,
                path: `groups/${group.id}`,
                text: [group.name, group.description].filter(Boolean).join('\n'),
              })
            }
          />
        )}
        <Button label="Leave group" kind="danger" busy={busy === 'leave'} onPress={leave} />
        {owner ? (
          <Button
            label="Delete group for everyone"
            kind="danger"
            busy={busy === 'delete'}
            onPress={() =>
              confirm(`Delete ${group.name}?`, 'Every member loses the group, along with its quiet times, comments, chat and prayers.', 'Delete', () =>
                act(async () => {
                  await deleteGroup(db, me, group);
                  router.navigate('/');
                }, busyFor('delete')),
              )
            }
          />
        ) : null}
      </View>
    </Screen>
  );
}

function PlanPicker({ group, busy, onPick }: { group: MyGroup; busy: boolean; onPick: (plan: Plan | null) => void }) {
  const { today } = useReady();
  const [custom, setCustom] = useState(false);
  const [title, setTitle] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [days, setDays] = useState('');

  const parsed = (() => {
    const read = (text: string, last: boolean) => {
      const m = text.trim().match(/^(.+?)\s*(\d+)?$/);
      const book = m ? findBook(m[1]) : undefined;
      if (!book) return null;
      const chapter = m?.[2] ? Math.min(book.chapters, Math.max(1, Number(m[2]))) : last ? book.chapters : 1;
      return { book: book.name, chapter };
    };
    const start = read(from, false);
    const end = read(to || from, true);
    const n = Number(days);
    if (!start || !end || !Number.isFinite(n) || n < 1) return null;
    return { title: title.trim() || `${start.book} ${start.chapter} to ${end.book} ${end.chapter}`, start, end, days: n, startDay: today } as Plan;
  })();

  return (
    <Card>
      {group.plan ? (
        <View style={{ marginBottom: space.sm }}>
          <T variant="bodyStrong">{group.plan.title}</T>
          <T variant="caption" color="textSecondary">
            {shortDate(group.plan.startDay)} to {shortDate(planEndDay(group.plan))}
          </T>
          <Button label="Stop this plan" kind="quiet" busy={busy} onPress={() => onPick(null)} style={{ alignSelf: 'flex-start' }} />
        </View>
      ) : (
        <T variant="caption" color="textSecondary" style={{ marginBottom: space.sm }}>
          Pick a plan and everyone sees the same reading each day, starting today.
        </T>
      )}
      {PLAN_PRESETS.map((preset) => {
        const on = group.plan?.title === preset.title;
        return (
          <Pressable
            key={preset.key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onPick(planFromPreset(preset, today))}
            style={[styles.row, { gap: space.md, paddingVertical: space.sm }]}
          >
            <Icon name={on ? 'checkmark.circle.fill' : 'book'} color={on ? 'accent' : 'textSecondary'} />
            <T style={{ flex: 1 }}>{preset.title}</T>
          </Pressable>
        );
      })}
      {custom ? (
        <View style={{ marginTop: space.sm }}>
          <Field label="Plan name" value={title} onChangeText={setTitle} placeholder="Romans together" maxLength={60} />
          <Field label="Start" value={from} onChangeText={setFrom} placeholder="Romans 1" autoCapitalize="words" />
          <Field label="End" value={to} onChangeText={setTo} placeholder="Romans 16" autoCapitalize="words" />
          <Field label="Days" value={days} onChangeText={setDays} placeholder="16" keyboardType="number-pad" />
          <Button label="Start this plan today" disabled={!parsed} busy={busy} onPress={() => parsed && onPick(parsed)} style={{ marginTop: space.md }} />
        </View>
      ) : (
        <Button label="Make your own plan" kind="quiet" onPress={() => setCustom(true)} style={{ alignSelf: 'flex-start' }} />
      )}
    </Card>
  );
}
