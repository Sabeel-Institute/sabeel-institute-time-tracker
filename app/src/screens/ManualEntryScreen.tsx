import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { leaveIfShowing } from '../nav';
import {
  addDays,
  dayKeyFor,
  deviceTimeZone,
  entryDisplayTimeZone,
  entryTimesValid,
  formInstant,
  tzLabelFor,
} from '@sabeel/shared';
import { useActivities } from '../activities';
import { createManualEntry, explainEntryWriteError } from '../entries';
import { useUser } from '../users';
import { EntryForm } from '../components/EntryForm';
import { Button, Chips, ErrorText, Notice, Screen, Spinner } from '../components/ui';
import { getTheme } from '../theme';

const t = getTheme();

export function ManualEntryScreen({
  uid,
  forUid,
  forName,
  dayKey,
}: {
  /** The signed-in user (the writer). */
  uid: string;
  /** When set, hours are logged on this user's behalf (manager/approver flow). */
  forUid?: string;
  forName?: string;
  /** The day to open on; today when absent. */
  dayKey?: string;
}) {
  const nav = useNavigation();
  const activities = useActivities({ includeArchived: false });
  const targetUid = forUid ?? uid;
  // The work's timezone is the TARGET user's last-seen one (App.tsx keeps it
  // current on every active sign-in), never the writer's. Falls back to this
  // device only while the profile is loading or for an account that has not
  // opened the app since timezones were recorded.
  const target = useUser(targetUid);
  const onBehalf = forUid !== undefined && forUid !== uid;
  const waitingForTarget = onBehalf && target === undefined;
  const missingTarget = onBehalf && target === null;
  // Sanitize unknown/stored legacy zones rather than letting Intl throw during render.
  const tz = entryDisplayTimeZone(target?.timeZone ?? deviceTimeZone());
  const todayKey = dayKeyFor(Date.now(), tz);

  const [activityId, setActivityId] = useState<string | null>(null);
  const [dateKey, setDateKey] = useState(dayKey ?? todayKey);
  const dateTouched = useRef(dayKey !== undefined);
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('17:00');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [targetTimedOut, setTargetTimedOut] = useState(false);

  // A listener error leaves useUser undefined forever; do not spin indefinitely.
  useEffect(() => {
    if (!waitingForTarget) {
      setTargetTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setTargetTimedOut(true), 8000);
    return () => clearTimeout(timer);
  }, [waitingForTarget]);

  // The target's timezone may arrive after the first render; move an untouched
  // date to that person's today once it does.
  useEffect(() => {
    if (waitingForTarget || dateTouched.current) return;
    setDateKey(todayKey);
  }, [waitingForTarget, todayKey]);

  const chooseDate = (day: string) => {
    dateTouched.current = true;
    setDateKey(day);
  };

  const activity = activities?.find((a) => a.id === activityId) ?? null;
  // Read in the timezone the WORK happened in, which is not the writer's when a
  // manager logs hours on someone else's behalf.
  const start = formInstant(dateKey, from, tz);
  const end = formInstant(dateKey, to, tz);
  const futureDay = dateKey > todayKey;
  const valid =
    !waitingForTarget && !missingTarget && !futureDay
    && activity && start !== null && end !== null && entryTimesValid({ start, end });

  if (waitingForTarget) {
    return (
      <Screen width="read">
        {targetTimedOut ? (
          <>
            <Notice tone="error">
              Could not load their profile. Check your connection and go back to try again.
            </Notice>
            <Button label="Go back" kind="secondary" onPress={() => nav.goBack()} />
          </>
        ) : (
          <Spinner label="Loading their time zone…" />
        )}
      </Screen>
    );
  }
  if (missingTarget) {
    return (
      <Screen width="read">
        <Notice tone="info">This person's profile is no longer available.</Notice>
      </Screen>
    );
  }

  const save = async () => {
    if (!valid || !activity || start === null || end === null) return;
    setError(null);
    try {
      await createManualEntry({
        uid: targetUid,
        activity,
        start,
        end,
        note,
        timeZone: tz,
        creatorUid: uid,
      });
      leaveIfShowing(nav);
    } catch (e) {
      setError(explainEntryWriteError(e));
    }
  };

  const yesterdayKey = addDays(todayKey, -1);
  return (
    <Screen width="read">
      {onBehalf ? (
        <Notice tone="info">
          Adding hours for {target?.displayName ?? forName ?? targetUid}
          {/* Which clock these times are read against is not guessable — say it,
              but only when it differs from the one this device would have used. */}
          {tz !== deviceTimeZone() ? `. Times are ${tzLabelFor(Date.now(), tz)}.` : '.'}
        </Notice>
      ) : null}
      <EntryForm
        activities={activities}
        activityId={activityId}
        onActivity={setActivityId}
        dateKey={dateKey}
        onDate={chooseDate}
        dateShortcuts={
          <Chips
            label="Day"
            value={dateKey === todayKey ? 'today' : dateKey === yesterdayKey ? 'yesterday' : 'other'}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'yesterday', label: 'Yesterday' },
            ]}
            onChange={(day) => chooseDate(day === 'today' ? todayKey : yesterdayKey)}
          />
        }
        from={from}
        onFrom={setFrom}
        to={to}
        onTo={setTo}
        span={start !== null && end !== null ? { start, end } : null}
        note={note}
        onNote={setNote}
        noteLabel="What did you work on? (optional)"
      />

      <Button label="Save hours" onPress={save} disabled={!valid} />
      {futureDay ? (
        <Text style={styles.hint}>Choose today or an earlier day.</Text>
      ) : !valid && activity ? (
        <Text style={styles.hint}>The end has to be after the start, on the same day, and at most 24 hours later.</Text>
      ) : null}
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 14, color: t.text.secondary },
});
