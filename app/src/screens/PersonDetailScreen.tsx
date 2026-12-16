import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  dayKeyFor,
  deviceTimeZone,
  exportFileName,
  formatHours,
  indexReport,
  isBlocking,
  monthDays,
  monthOf,
  monthsBetween,
  monthTitle,
  personMonths,
  STATE,
  summaryCsv,
  weekDetail,
  weekLabel,
  weeksOfMonths,
  type ReportPerson,
} from '@sabeel/shared';
import type { RootStackParamList } from '../nav';
import { useActivities } from '../activities';
import { useUsers } from '../users';
import { dayOfHere, useApproverUids, useReportPeople, useReportWeeks } from '../reporting';
import { saveCsv } from '../saveCsv';
import { Button, Empty, ErrorText, Screen, Segmented, Spinner, StatusChip } from '../components/ui';
import { Icon } from '../icons';
import { getTheme, spacing } from '../theme';
import { Kpi, Tile, tabular } from './reports/parts';

const t = getTheme();

/** Everything one person has: Reports asks from well before the app began. */
const SINCE_THE_START = '2000-01-01';

/**
 * ONE PERSON: every week they have, month by month, newest first, with what
 * happened to each. "Not approved" narrows it to the weeks someone still has to
 * act on. A week opens its timesheet. Opened from a month (Payroll), that month
 * is the one shown open; otherwise the newest.
 */
export function PersonDetailScreen({ uid, displayName, month }: { uid: string; displayName: string; month?: string }) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const todayKey = dayKeyFor(Date.now(), deviceTimeZone());
  const thisMonth = monthOf(todayKey);
  const users = useUsers();
  const people = useReportPeople(users);
  const eligible = useApproverUids();
  const activities = useActivities({ includeArchived: true });
  const { data, error, retry } = useReportWeeks(
    useMemo(() => ({ uid, fromKey: SINCE_THE_START, toKey: monthDays(thisMonth).toKey }), [uid, thisMonth]),
  );
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const user = users?.find((u) => u.uid === uid);
  const shownName = user?.displayName ?? displayName;
  const person: ReportPerson = useMemo(
    () =>
      people?.find((p) => p.uid === uid)
      ?? { uid, name: shownName, email: '', joinedKey: null, active: false, approverUid: null, admin: false },
    [people, uid, shownName],
  );
  const nameOf = (id: string) => users?.find((u) => u.uid === id)?.displayName.split(' ')[0] ?? 'someone';
  const activityName = (id: string) =>
    activities?.find((a) => a.id === id)?.name ?? data?.activityNames[id] ?? 'Removed activity';

  const model = useMemo(() => {
    // The person's join day decides which early weeks are theirs: wait for it.
    if (!data || !people || !eligible) return null;
    const index = indexReport(data, eligible);
    let first = thisMonth;
    for (const [, periodKey] of data.hours) if (monthOf(periodKey) < first) first = monthOf(periodKey);
    for (const s of data.sheets) if (monthOf(s.periodKey) < first) first = monthOf(s.periodKey);
    if (person.joinedKey && monthOf(person.joinedKey) < first) first = monthOf(person.joinedKey);
    const months = monthsBetween(first, thisMonth);
    const weeks = weeksOfMonths(first, thisMonth, todayKey).filter((w) => !w.future);
    return { index, weeks, months: personMonths(index, person, months, todayKey) };
  }, [data, people, eligible, person, thisMonth, todayKey]);

  if (!model) {
    return (
      <Screen title={shownName} width="read">
        {error && !data ? (
          <>
            <ErrorText error={error} />
            <Button label="Try again" onPress={retry} />
          </>
        ) : (
          <Spinner label="Finding their weeks…" />
        )}
      </Screen>
    );
  }

  const year = todayKey.slice(0, 4);
  const yearApproved = model.months.filter((m) => m.month.startsWith(year)).reduce((a, m) => a + m.approved, 0);
  const pending = model.months.reduce((a, m) => a + m.pending, 0);
  const openCount = model.months.reduce((a, m) => a + m.openCount, 0);
  const role = user?.admin ? 'Admin' : user?.role === 'manager' ? 'Manager' : 'Member';
  const approver = !user
    ? ''
    : user.approverUid === null
      ? 'No approver chosen'
      : user.approverUid === uid
        ? 'Approves their own timesheets'
        : `Approver: ${users?.find((u) => u.uid === user.approverUid)?.displayName ?? 'a removed account'}`;
  const first = month && model.months.some((m) => m.month === month) ? month : model.months[0]?.month;
  const isOpen = (m: string) => onlyOpen || (expanded[m] ?? m === first);

  // Use exactly the weeks the screen shows, including one that is still
  // viewer-future but already has data in the person's work-local calendar.
  const exportWeeks = model.months
    .flatMap((m) => m.weeks.map((w) => w.week))
    .sort((a, b) => a.fromKey.localeCompare(b.fromKey));
  const download = async () => {
    if (exportWeeks.length === 0) return;
    setDownloadError(null);
    setStatus(null);
    try {
      const csv = summaryCsv('week', { index: model.index, people: [person], weeks: exportWeeks, activityId: null, pending: true, activityName });
      const file = exportFileName(exportWeeks[0].fromKey, exportWeeks[exportWeeks.length - 1].toKey, 'week', true, person.name);
      setStatus(await saveCsv(file, csv));
    } catch (e) {
      setDownloadError((e as Error).message);
    }
  };

  const shown = model.months
    .map((m) => ({ ...m, weeks: onlyOpen ? m.weeks.filter((w) => isBlocking(w.cell.state, person.active)) : m.weeks }))
    .filter((m) => m.weeks.length > 0);

  return (
    <Screen title={shownName} subtitle={[role, approver].filter(Boolean).join(' · ')} width="read">
      <ErrorText error={error} />
      {error ? <Button label="Try again" onPress={retry} /> : null}
      <View style={styles.tiles}>
        <Tile hero>
          <Kpi minutes={yearApproved} label={`approved in ${year}`} big />
        </Tile>
        <Tile>
          <Kpi minutes={pending} label="not approved yet" soft />
        </Tile>
      </View>
      <Segmented
        value={onlyOpen ? 'open' : 'all'}
        options={[
          { value: 'all', label: 'All weeks' },
          { value: 'open', label: `Not approved (${openCount})` },
        ]}
        onChange={(v) => setOnlyOpen(v === 'open')}
      />
      {shown.length === 0 ? (
        <Empty>{onlyOpen ? 'Every finished week is approved.' : 'No weeks yet.'}</Empty>
      ) : (
        <View style={styles.months} testID="person-months">
          {shown.map((m) => {
            const open = isOpen(m.month);
            return (
              <View key={m.month} style={styles.month}>
                <Pressable
                  accessibilityRole="button"
                  aria-expanded={open}
                  accessibilityLabel={`${monthTitle(m.month)}, ${formatHours(m.approved)} approved hours${
                    m.openCount ? `, ${m.openCount} not approved` : ''
                  }`}
                  onPress={() => setExpanded({ ...expanded, [m.month]: !open })}
                  disabled={onlyOpen}
                  style={({ pressed }) => [styles.monthHead, pressed ? styles.pressed : null]}
                >
                  <Icon name={open ? 'expand-more' : 'chevron-right'} size={20} color={t.text.secondary} />
                  <View style={styles.monthText}>
                    <Text style={styles.monthTitle}>{monthTitle(m.month)}</Text>
                    {m.openCount ? <Text style={styles.monthOpen}>{m.openCount} not approved</Text> : null}
                  </View>
                  <Text style={[styles.monthTotal, tabular]}>{formatHours(m.approved)} h</Text>
                </Pressable>
                {open
                  ? m.weeks.map(({ week, cell }) => {
                      const st = STATE[cell.state];
                      const detail = weekDetail(cell, nameOf, dayOfHere);
                      return (
                        <Pressable
                          key={week.fromKey}
                          accessibilityRole="button"
                          accessibilityLabel={`${weekLabel(week)}, ${st.label}. Open the timesheet.`}
                          onPress={() =>
                            nav.navigate('TimesheetReview', { uid, displayName, periodKey: week.fromKey })
                          }
                          style={({ pressed }) => [styles.week, pressed ? styles.pressed : null]}
                        >
                          <View style={styles.weekText}>
                            <Text style={styles.weekLabel}>{weekLabel(week)}</Text>
                            <StatusChip label={st.label} tone={st.tone} />
                            {detail ? <Text style={styles.detail}>{detail}</Text> : null}
                          </View>
                          <Text style={[styles.weekHours, cell.state === 'approved' ? null : styles.soft, tabular]}>
                            {cell.minutes ? `${formatHours(cell.minutes)} h` : '—'}
                          </Text>
                          <Icon name="chevron-right" size={22} color={t.text.muted} />
                        </Pressable>
                      );
                    })
                  : null}
              </View>
            );
          })}
        </View>
      )}
      <View style={styles.actions}>
        <Button label="Download CSV" kind="quiet" onPress={download} />
      </View>
      {status ? <Text style={styles.detail}>{status}</Text> : null}
      <ErrorText error={downloadError} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) },
  months: { gap: spacing(2) },
  month: {
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    overflow: 'hidden',
  },
  monthHead: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), minHeight: 52, paddingHorizontal: spacing(3) },
  monthText: { flex: 1, minWidth: 0, paddingVertical: spacing(2) },
  monthTitle: { fontSize: 16, fontWeight: '700', color: t.text.primary },
  monthOpen: { fontSize: 13, fontWeight: '600', color: t.accent.goldText },
  monthTotal: { fontSize: 15, fontWeight: '700', color: t.text.primary },
  week: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(3),
    paddingLeft: spacing(4),
    paddingRight: spacing(3),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: t.border.subtle,
  },
  weekText: { flex: 1, minWidth: 0, gap: 3 },
  weekLabel: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  weekHours: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  soft: { color: t.text.secondary, fontWeight: '400' },
  detail: { fontSize: 13, color: t.text.secondary },
  pressed: { backgroundColor: t.bg.inset },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
});
