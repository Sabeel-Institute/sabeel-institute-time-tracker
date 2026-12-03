import { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { dayKeyFor, dayLabel, deviceTimeZone, formatDuration, periodLabel } from '@sabeel/shared';
import type { RootStackParamList } from '../nav';
import { useApprovalQueue, type Timesheet } from '../timesheets';
import { useUsers } from '../users';
import { Empty, Row, RowList, Screen, Spinner } from '../components/ui';

/**
 * The weeks waiting for me to decide, oldest first. Who holds every other
 * week, and the weeks nobody can approve, are on Reports → Payroll.
 */
export function ApprovalsScreen({ uid }: { uid: string }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const queue = useApprovalQueue(uid);
  const users = useUsers();
  const byUid = useMemo(() => new Map((users ?? []).map((u) => [u.uid, u])), [users]);
  const tz = deviceTimeZone();
  const row = (ts: Timesheet) => {
    const name = byUid.get(ts.uid)?.displayName ?? ts.uid;
    const detail = `${periodLabel({ fromKey: ts.periodKey, toKey: ts.toKey })} · submitted ${dayLabel(dayKeyFor(ts.submittedAt, tz))}`;
    return (
      <Row
        key={ts.id}
        label={name}
        detail={detail}
        value={formatDuration(ts.totalMinutes)}
        accessibilityLabel={`Review ${name}'s timesheet: ${detail}, ${formatDuration(ts.totalMinutes)}`}
        onPress={() => nav.navigate('TimesheetReview', { uid: ts.uid, displayName: name, periodKey: ts.periodKey })}
      />
    );
  };

  return (
    <Screen
      title="Approvals"
      subtitle={
        !queue?.length
          ? undefined
          : queue.length === 1
            ? 'One timesheet is waiting for your decision.'
            : `${queue.length} timesheets are waiting for your decision.`
      }
      width="read"
    >
      {queue === undefined ? (
        <Spinner label="Loading timesheets…" />
      ) : queue.length === 0 ? (
        <Empty>Nothing waiting for you. When someone submits a timesheet to you, it shows up here.</Empty>
      ) : (
        <RowList>{queue.map(row)}</RowList>
      )}
    </Screen>
  );
}
