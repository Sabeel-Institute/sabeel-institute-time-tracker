import { useCallback, useMemo, useState } from 'react';
import { addMonths, dayKeyFor, deviceTimeZone, monthDays, monthOf } from '@sabeel/shared';
import { useActivities } from '../activities';
import { useUsers } from '../users';
import { useApproverUids, useReportPeople, useReportWeeks } from '../reporting';
import { Screen, Segmented } from '../components/ui';
import { HoursTab } from './reports/HoursTab';
import { PayrollTab } from './reports/PayrollTab';

/** How far back Hours reaches: this month and the eleven before it. */
const HOURS_MONTHS = 12;

/**
 * REPORTS answers two questions, so it has two tabs. Payroll: one month, ready
 * or not, and the file for payroll. Hours: where the time went over any run of
 * weeks. A person's name anywhere opens all their weeks.
 */
export function ReportsScreen() {
  const todayKey = dayKeyFor(Date.now(), deviceTimeZone());
  const thisMonth = monthOf(todayKey);
  const activities = useActivities({ includeArchived: true });
  const people = useReportPeople(useUsers());
  const eligible = useApproverUids();

  const [tab, setTab] = useState<'payroll' | 'hours'>('payroll');
  // Last month: the one payroll is usually being run for.
  const [month, setMonth] = useState(() => addMonths(thisMonth, -1));

  // One fetch serves Hours and any month of Payroll inside it; an older month
  // is fetched on its own.
  const firstMonth = addMonths(thisMonth, -(HOURS_MONTHS - 1));
  const recent = useReportWeeks(
    useMemo(
      () => ({ fromKey: monthDays(firstMonth).fromKey, toKey: monthDays(thisMonth).toKey }),
      [firstMonth, thisMonth],
    ),
  );
  const older = useReportWeeks(useMemo(() => (month < firstMonth ? monthDays(month) : null), [month, firstMonth]));
  const payrollData = month < firstMonth ? older : recent;

  const activityNames = recent.data?.activityNames;
  const activityName = useCallback(
    (id: string) =>
      activities?.find((a) => a.id === id)?.name
      ?? activityNames?.[id]
      ?? older.data?.activityNames[id]
      ?? 'Removed activity',
    [activities, activityNames, older.data],
  );

  return (
    <Screen title="Reports" subtitle="Approved hours for payroll, and where the time goes." width="list">
      <Segmented
        value={tab}
        options={[
          { value: 'payroll', label: 'Payroll' },
          { value: 'hours', label: 'Hours' },
        ]}
        onChange={setTab}
      />
      {tab === 'payroll' ? (
        <PayrollTab
          month={month}
          onMonth={setMonth}
          todayKey={todayKey}
          data={payrollData.data}
          dataFrom={month < firstMonth ? month : firstMonth}
          people={people}
          eligible={eligible}
          activityName={activityName}
          error={payrollData.error}
          onRetry={payrollData.retry}
        />
      ) : (
        <HoursTab
          todayKey={todayKey}
          data={recent.data}
          people={people}
          eligible={eligible}
          activities={activities}
          activityName={activityName}
          error={recent.error}
          onRetry={recent.retry}
        />
      )}
    </Screen>
  );
}
