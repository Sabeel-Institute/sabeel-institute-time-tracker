import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  addMonths,
  formatHours,
  indexReport,
  monthName,
  monthOf,
  rangePresets,
  rangeWords,
  summarize,
  weekLabel,
  weeksOfMonths,
  withEveryone,
  type ReportPerson,
  type ReportWeeks,
  type RangePresetId,
  type Week,
  type WeekRange,
} from '@sabeel/shared';
import type { RootStackParamList } from '../../nav';
import type { Activity } from '../../activities';
import { SearchablePicker } from '../../components/SearchablePicker';
import { Button, Card, Empty, ErrorText, Segmented, Spinner, TextButton } from '../../components/ui';
import { useLayout } from '../../theme/layout';
import { getTheme, spacing } from '../../theme';
import { ExportSheet } from './ExportSheet';
import { BarList, ChartKey, Count, Kpi, Tile, WeekChart, tabular } from './parts';
import { WeekSheet, WeekStrip } from './WeekPicker';

const t = getTheme();

const pct = (part: number, whole: number) => `${Math.round((part / Math.max(whole, 1)) * 100)}%`;

/**
 * Where the weeks to choose from start: the first month the rows have anything
 * in, but at least three months back, so every common choice has its weeks.
 */
function firstMonthShown(data: ReportWeeks, todayKey: string): string {
  let first = addMonths(monthOf(todayKey), -3);
  for (const [, periodKey] of data.hours) if (monthOf(periodKey) < first) first = monthOf(periodKey);
  for (const s of data.sheets) if (monthOf(s.periodKey) < first) first = monthOf(s.periodKey);
  return first;
}

/**
 * HOURS: any run of weeks, for everyone or one person, all activities or one.
 * The big number is always approved hours; hours not approved yet stand beside
 * it, never in it.
 */
export function HoursTab({
  todayKey,
  data,
  people,
  eligible,
  activities,
  activityName,
  error,
  onRetry,
}: {
  todayKey: string;
  data: ReportWeeks | undefined;
  people: ReportPerson[] | undefined;
  /** Who may approve now (useApproverUids). */
  eligible: ReadonlySet<string> | undefined;
  activities: Activity[] | undefined;
  activityName: (id: string) => string;
  error: string | null;
  onRetry: () => void;
}) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isWide } = useLayout();
  // The weeks chosen, by their first days: they outlast a new set of rows.
  const [chosen, setChosen] = useState<{ from: string; to: string; preset?: RangePresetId } | null>(null);
  const [barKey, setBarKey] = useState<string | null>(null);
  const [personUid, setPersonUid] = useState<string | null>(null);
  const [activityId, setActivityId] = useState<string | null>(null);
  const [breakdown, setBreakdown] = useState<'activity' | 'person'>('activity');
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState(false);

  const base = useMemo(() => {
    if (!data || !people || !eligible) return null;
    const weeks = weeksOfMonths(firstMonthShown(data, todayKey), monthOf(todayKey), todayKey);
    const presets = rangePresets(weeks);
    return { index: indexReport(data, eligible), everyone: withEveryone(people, data), weeks, presets };
  }, [data, people, eligible, todayKey]);

  const view = useMemo(() => {
    if (!base) return null;
    const { weeks, presets, index, everyone } = base;
    const at = (key: string | undefined) => weeks.findIndex((w) => w.fromKey === key);
    // This month, once it has a couple of weeks to show; before that, last month.
    const now = weeks.find((w) => w.current);
    const fallback = presets.find((p) => p.id === (now && now.weekNo < 3 ? 'lastMonth' : 'thisMonth')) ?? presets[0];
    let range: WeekRange = { from: at(chosen?.from), to: at(chosen?.to), preset: chosen?.preset };
    if (range.from < 0 || range.to < 0) range = { from: fallback.from, to: fallback.to, preset: fallback.id };
    const rangeWeeks = weeks.slice(range.from, range.to + 1);
    const scope = personUid ? everyone.filter((p) => p.uid === personUid) : everyone;
    const sum = summarize(index, scope, rangeWeeks, activityId);
    // The small bars over every week of the strip, for the same people and activity.
    const all = summarize(index, scope, weeks, activityId).weeks.map((w) => w.approved + w.pending);
    return { range, rangeWeeks, scope, sum, all };
  }, [base, chosen, personUid, activityId]);

  const exportScope = useMemo(
    () => (base && view ? { index: base.index, people: view.scope, weeks: view.rangeWeeks, activityId, activityName } : null),
    [base, view, activityId, activityName],
  );

  if (!base || !view) {
    return error && !data ? (
      <>
        <ErrorText error={error} />
        <Button label="Try again" onPress={onRetry} />
      </>
    ) : (
      <>
        <ErrorText error={error} />
        <Spinner label="Adding up the hours…" />
      </>
    );
  }

  const { weeks, presets, everyone } = base;
  const { range, rangeWeeks, sum } = view;
  const setRange = (r: WeekRange) => {
    setChosen({ from: weeks[r.from].fromKey, to: weeks[r.to].fromKey, preset: r.preset });
    setBarKey(weeks[r.to].fromKey);
  };
  const words = rangeWords(weeks[range.from], weeks[range.to]);
  const count = `${rangeWeeks.length} ${rangeWeeks.length === 1 ? 'week' : 'weeks'}`;
  const person = personUid ? everyone.find((p) => p.uid === personUid) : undefined;
  // The week tapped, else the latest week with any hours, else the latest week.
  const tapped = sum.weeks.findIndex((s) => s.week.fromKey === barKey);
  const latestWithHours = sum.weeks.findLastIndex((s) => s.approved + s.pending > 0);
  const barIndex = tapped >= 0 ? tapped : latestWithHours >= 0 ? latestWithHours : sum.weeks.length - 1;
  const bar = sum.weeks[barIndex];
  const barWeek: Week = bar.week;

  const personItems = [
    { id: '', label: 'Everyone' },
    ...everyone
      .filter((p) => p.active || base.index.uidsIn(weeks).has(p.uid))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ id: p.uid, label: p.name, sublabel: p.email })),
  ];
  const activityItems = [
    { id: '', label: 'All activities' },
    ...(activities ?? []).filter((a) => a.status === 'active').map((a) => ({ id: a.id, label: a.name })),
    ...(activities ?? []).filter((a) => a.status === 'archived').map((a) => ({ id: a.id, label: `${a.name} (archived)` })),
  ];

  const byActivity = (
    <BarList
      testID="hours-by-activity"
      items={sum.activities.map((a) => ({
        key: a.activityId,
        name: activityName(a.activityId),
        minutes: a.approved,
        share: pct(a.approved, sum.approved),
        onPress: () => setActivityId(activityId === a.activityId ? null : a.activityId),
        accessibilityLabel: `${activityName(a.activityId)}, ${formatHours(a.approved)} hours. ${
          activityId === a.activityId ? 'Show every activity.' : `Show only ${activityName(a.activityId)}.`
        }`,
      }))}
    />
  );
  const byPerson = (
    <BarList
      testID="hours-by-person"
      items={sum.people.map((x) => ({
        key: x.person.uid,
        name: x.person.name,
        minutes: x.approved,
        share: pct(x.approved, sum.approved),
        ...(x.pending ? { extra: `+ ${formatHours(x.pending)} h not approved yet` } : {}),
        onPress: () => nav.navigate('PersonDetail', { uid: x.person.uid, displayName: x.person.name }),
        accessibilityLabel: `${x.person.name}, ${formatHours(x.approved)} approved hours. Show their weeks.`,
      }))}
    />
  );
  const noApproved = <Empty>No approved hours in these weeks.</Empty>;

  return (
    <>
      <ErrorText error={error} />
      {error ? <Button label="Try again" onPress={onRetry} /> : null}
      <Card testID="hours-range">
        <View style={styles.rangeTop}>
          <View style={styles.rangeText}>
            <Text style={styles.eyebrow}>Weeks</Text>
            <Text style={styles.rangeWords} testID="hours-range-words">
              {words.words}
            </Text>
            <Text style={styles.hint}>
              {words.dates} · {count}
            </Text>
          </View>
          {isWide ? null : (
            <View>
              <Button label="Change" kind="secondary" onPress={() => setPicking(true)} />
            </View>
          )}
        </View>
        {isWide ? (
          <WeekStrip weeks={weeks} range={range} onChange={setRange} presets={presets} weekMinutes={view.all} />
        ) : null}
      </Card>
      {picking ? (
        <WeekSheet weeks={weeks} range={range} onApply={setRange} presets={presets} onClose={() => setPicking(false)} />
      ) : null}

      <View style={styles.filters}>
        <View style={styles.filter}>
          <Text style={styles.label}>Person</Text>
          <SearchablePicker
            items={personItems}
            selectedId={personUid ?? ''}
            onSelect={(id) => setPersonUid(id || null)}
            placeholder="Everyone"
            title="Show one person"
          />
        </View>
        <View style={styles.filter}>
          <Text style={styles.label}>Activity</Text>
          <SearchablePicker
            items={activityItems}
            selectedId={activityId ?? ''}
            onSelect={(id) => setActivityId(id || null)}
            placeholder="All activities"
            title="Show one activity"
          />
        </View>
      </View>
      {personUid || activityId ? (
        <TextButton
          label="Clear filters"
          onPress={() => {
            setPersonUid(null);
            setActivityId(null);
          }}
        />
      ) : null}

      <View style={styles.tiles}>
        <Tile hero>
          <Kpi minutes={sum.approved} label="approved" big />
        </Tile>
        <Tile>
          <Kpi minutes={sum.pending} label="not approved yet, not counted" soft />
        </Tile>
        <Tile>
          {sum.fullWeekAverage === null ? (
            <Count value="—" label="a full week, on average" />
          ) : (
            <Kpi minutes={sum.fullWeekAverage} label="a full week, on average" />
          )}
        </Tile>
        <Tile>
          {person ? (
            <Count
              value={String(sum.weeks.filter((w) => w.approved > 0).length)}
              label="weeks with approved hours"
            />
          ) : (
            <Count value={String(sum.people.filter((x) => x.approved > 0).length)} label="people with approved hours" />
          )}
        </Tile>
      </View>

      <Card testID="hours-chart">
        <View style={styles.chartHead}>
          <Text style={styles.cardTitle} role="heading" aria-level={2}>
            Hours each week
          </Text>
          <Text style={styles.hint}>
            {person ? person.name : 'Everyone'} · {activityId ? activityName(activityId) : 'all activities'} · {words.dates}
          </Text>
        </View>
        <Text style={styles.readout} testID="hours-readout">
          <Text style={styles.readoutWeek}>
            Week {barWeek.weekNo} of {monthName(barWeek.month)}, {weekLabel(barWeek)}
            {barWeek.current ? ' (this week)' : ''}:{' '}
          </Text>
          <Text style={tabular}>{formatHours(bar.approved)} h approved</Text>
          <Text style={[styles.hint, tabular]}>
            {bar.pending ? ` · ${formatHours(bar.pending)} h not approved yet` : ' · nothing waiting'}
          </Text>
        </Text>
        <WeekChart sums={sum.weeks} selected={barIndex} onSelect={(i) => setBarKey(sum.weeks[i].week.fromKey)} />
        <ChartKey />
      </Card>

      {isWide ? (
        <View style={styles.two}>
          <View style={styles.col}>
            <Card>
              <Text style={styles.cardTitle} role="heading" aria-level={2}>
                By activity
              </Text>
              <Text style={styles.hint}>Approved hours. Choose one to see only its hours.</Text>
              {sum.activities.length ? byActivity : noApproved}
            </Card>
          </View>
          {person ? null : (
            <View style={styles.col}>
              <Card>
                <Text style={styles.cardTitle} role="heading" aria-level={2}>
                  By person
                </Text>
                <Text style={styles.hint}>Approved hours. Choose someone to see all their weeks.</Text>
                {sum.people.length ? byPerson : noApproved}
              </Card>
            </View>
          )}
        </View>
      ) : (
        <Card>
          {person ? null : (
            <Segmented
              value={breakdown}
              options={[
                { value: 'activity', label: 'By activity' },
                { value: 'person', label: 'By person' },
              ]}
              onChange={setBreakdown}
            />
          )}
          {breakdown === 'person' && !person
            ? sum.people.length
              ? byPerson
              : noApproved
            : sum.activities.length
              ? byActivity
              : noApproved}
        </Card>
      )}

      <Button label="Download these hours" kind="secondary" onPress={() => setExporting(true)} />
      {exporting && exportScope ? (
        <ExportSheet
          visible
          onClose={() => setExporting(false)}
          title={`Download these hours, ${words.dates}`}
          scope={exportScope}
          person={person ?? null}
          pendingMinutes={sum.pending}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: t.text.secondary },
  label: { fontSize: 13, fontWeight: '600', color: t.text.secondary },
  eyebrow: { fontSize: 12, fontWeight: '700', color: t.text.secondary, letterSpacing: 0.8, textTransform: 'uppercase' },
  rangeTop: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  rangeText: { flex: 1, minWidth: 0, gap: 2 },
  rangeWords: { fontSize: 18, fontWeight: '700', color: t.text.primary },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) },
  filter: { flexGrow: 1, flexBasis: 220, gap: spacing(1) },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3) },
  chartHead: { gap: 2 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: t.text.primary },
  readout: { fontSize: 14, color: t.text.primary },
  readoutWeek: { fontWeight: '600' },
  two: { flexDirection: 'row', gap: spacing(3), alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
});
