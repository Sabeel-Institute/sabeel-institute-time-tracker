import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  addMonths,
  formatHours,
  indexReport,
  monthName,
  monthOf,
  monthTitle,
  payroll,
  readiness,
  STATE,
  weekDetail,
  weekLabel,
  withEveryone,
  type Cell,
  type ReportPerson,
  type ReportWeeks,
  type Week,
} from '@sabeel/shared';
import type { RootStackParamList } from '../../nav';
import { dayOfHere } from '../../reporting';
import { CAN_PRINT, printTable } from '../../printStatement';
import { Button, Empty, ErrorText, Spinner, toneColour } from '../../components/ui';
import { useLayout } from '../../theme/layout';
import { getTheme, spacing } from '../../theme';
import { ExportSheet } from './ExportSheet';
import { Kpi, Meter, Stepper, tabular } from './parts';

const t = getTheme();

/** A week's cell in the grid: plain when approved, coloured and named when not. */
function cellLook(c: Cell): { text: string; word: string; box: object | null; wordStyle: object | null } {
  const h = formatHours(c.minutes);
  switch (c.state) {
    case 'approved':
      return { text: h, word: '', box: null, wordStyle: null };
    case 'submitted':
      return { text: h, word: 'Submitted', box: styles.cWait, wordStyle: styles.wWait };
    case 'rejected':
      return { text: h, word: 'Rejected', box: styles.cFix, wordStyle: styles.wFix };
    case 'draft':
      return { text: h, word: 'Not submitted', box: styles.cDraft, wordStyle: null };
    case 'open':
      return { text: h, word: 'So far', box: styles.cOpen, wordStyle: null };
    case 'nohours':
      return { text: '—', word: '', box: null, wordStyle: null };
    default:
      return { text: '', word: '', box: null, wordStyle: null };
  }
}

/**
 * PAYROLL: one month, the approved hours each person worked, and what keeps the
 * month from being complete, by name. Approved weeks are plain; only the weeks
 * that need someone are coloured.
 */
export function PayrollTab({
  month,
  onMonth,
  todayKey,
  data,
  people,
  activityName,
  error,
}: {
  month: string;
  onMonth: (m: string) => void;
  todayKey: string;
  data: ReportWeeks | undefined;
  people: ReportPerson[] | undefined;
  activityName: (id: string) => string;
  error: string | null;
}) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isWide } = useLayout();
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const model = useMemo(() => {
    if (!data || !people) return null;
    const index = indexReport(data);
    const everyone = withEveryone(people, data);
    const p = payroll(index, everyone, month, todayKey);
    return { index, everyone, p, ready: readiness(p) };
  }, [data, people, month, todayKey]);
  const scope = useMemo(
    () => (model ? { index: model.index, people: model.everyone, weeks: model.p.weeks, activityId: null, activityName } : null),
    [model, activityName],
  );

  const name = monthName(month);
  const nameOf = (uid: string) => people?.find((x) => x.uid === uid)?.name.split(' ')[0] ?? 'someone';
  const openPerson = (person: ReportPerson) =>
    nav.navigate('PersonDetail', { uid: person.uid, displayName: person.name });
  const openWeek = (person: ReportPerson, week: Week) =>
    nav.navigate('TimesheetReview', { uid: person.uid, displayName: person.name, periodKey: week.fromKey });

  const print = () => {
    if (!model) return;
    const { p, ready } = model;
    setStatus(
      printTable({
        title: `Hours for payroll, ${monthTitle(month)}`,
        subtitle: `${ready.headline}. Approved hours, in decimal hours.`,
        head: ['Person', ...p.weeks.map(weekLabel), 'Approved', 'Not approved yet'],
        rows: p.rows.map((r) => [
          r.person.name,
          ...r.cells.map((c) => (c.state === 'approved' ? formatHours(c.minutes) : c.minutes ? `(${formatHours(c.minutes)})` : '')),
          formatHours(r.approved),
          r.pending ? formatHours(r.pending) : '',
        ]),
        foot: ['Everyone', ...p.weekTotals.map(formatHours), formatHours(p.approved), formatHours(p.pending)],
        note: `${ready.subline} Hours in brackets are not approved yet and are not counted. 7.25 is 7 hours 15 minutes.`,
      }),
    );
  };

  const weeksSub = model
    ? `${weekLabel({ fromKey: model.p.weeks[0].fromKey, toKey: model.p.weeks[model.p.weeks.length - 1].toKey })} · ${model.p.weeks.length} weeks`
    : ' ';

  return (
    <>
      <Stepper
        title={monthTitle(month)}
        sub={weeksSub}
        onPrev={() => onMonth(addMonths(month, -1))}
        onNext={month < monthOf(todayKey) ? () => onMonth(addMonths(month, 1)) : null}
        prevLabel="Previous month"
        nextLabel="Next month"
      />
      <ErrorText error={error} />
      {!model ? (
        <Spinner label={`Adding up ${name}…`} />
      ) : (
        <>
          <View style={styles.actions}>
            <Button label="Download for payroll" onPress={() => setExporting(true)} />
            {CAN_PRINT ? <Button label="Print" kind="quiet" onPress={print} /> : null}
          </View>
          {status ? <Text style={styles.hint}>{status}</Text> : null}

          <View
            style={[
              styles.ready,
              model.ready.tone === 'ready' ? styles.readyOk : model.ready.tone === 'waiting' ? styles.readyWait : null,
            ]}
            testID="payroll-readiness"
          >
            <Text style={styles.readyHead} role="heading" aria-level={3}>
              {model.ready.headline}
            </Text>
            <Text style={styles.hint}>{model.ready.subline}</Text>
            <View style={styles.kpis}>
              <Kpi minutes={model.p.approved} label="approved, to be paid" big />
              <Kpi minutes={model.p.pending} label="not approved yet, left out" soft />
            </View>
            {model.p.expectedWeeks ? (
              <Meter
                ratio={model.p.approvedWeeks / model.p.expectedWeeks}
                label={`${model.p.approvedWeeks} of ${model.p.expectedWeeks} timesheets approved`}
              />
            ) : null}
            {model.p.open.length ? (
              <View style={styles.todo}>
                <Text style={styles.todoHead}>What {name} is waiting for</Text>
                {model.p.open.map((o) => {
                  const st = STATE[o.cell.state];
                  return (
                    <Pressable
                      key={`${o.person.uid}_${o.week.fromKey}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${o.person.name}, ${weekLabel(o.week)}, ${st.label}. Open the timesheet.`}
                      onPress={() => openWeek(o.person, o.week)}
                      style={({ pressed }) => [styles.todoRow, pressed ? styles.pressed : null]}
                    >
                      <View style={[styles.dot, { backgroundColor: toneColour(st.tone) }]} />
                      <View style={styles.todoText}>
                        <Text style={styles.todoName}>
                          {o.person.name} <Text style={styles.todoWeek}>· {weekLabel(o.week)}</Text>
                        </Text>
                        <Text style={styles.hint}>
                          {[st.label, weekDetail(o.cell, nameOf, dayOfHere)].filter(Boolean).join('. ')}
                        </Text>
                      </View>
                      <Text style={[styles.todoHours, tabular]}>{formatHours(o.cell.minutes)} h</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>

          {model.p.rows.length === 0 ? (
            <Empty>Nobody logged hours in {name}.</Empty>
          ) : isWide ? (
            <Grid model={model.p} onPerson={openPerson} />
          ) : (
            <Cards model={model.p} onPerson={openPerson} />
          )}
          {model.p.rows.length ? <Legend /> : null}
          {model.p.idle.length ? (
            <Text style={styles.hint}>
              No hours in {name}: {model.p.idle.map((x) => x.name).join(', ')}.
            </Text>
          ) : null}
          {exporting && scope ? (
            <ExportSheet
              visible
              onClose={() => setExporting(false)}
              title={`Download for payroll, ${monthTitle(month)}`}
              scope={scope}
              person={null}
              pendingMinutes={model.p.pending}
            />
          ) : null}
        </>
      )}
    </>
  );
}

type PayrollModel = ReturnType<typeof payroll>;

/** WIDE: people down, weeks across, totals at the end and the foot. */
function Grid({ model, onPerson }: { model: PayrollModel; onPerson: (p: ReportPerson) => void }) {
  const weekCol = (w: Week) => ({ flexGrow: 1, flexBasis: 0, minWidth: w.days < 4 ? 72 : 88 });
  return (
    <ScrollView horizontal contentContainerStyle={styles.gridScroll}>
      <View style={styles.grid} testID="payroll-grid">
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.thText, styles.personCol]}>Person</Text>
          {model.weeks.map((w) => (
            <View key={w.fromKey} style={[weekCol(w), styles.numCell, styles.cellPad]}>
              <Text style={styles.thText}>{weekLabel(w)}</Text>
              <Text style={styles.thSub}>
                Week {w.weekNo}
                {w.days < 7 ? `, ${w.days} ${w.days === 1 ? 'day' : 'days'}` : ''}
              </Text>
            </View>
          ))}
          <Text style={[styles.thText, styles.totalCol]}>Approved</Text>
          <Text style={[styles.thText, styles.totalCol]}>Not approved yet</Text>
        </View>
        {model.rows.map((r) => (
          <Pressable
            key={r.person.uid}
            accessibilityRole="button"
            accessibilityLabel={`${r.person.name}: ${formatHours(r.approved)} approved hours${
              r.pending ? `, ${formatHours(r.pending)} not approved yet` : ''
            }. Show their weeks.`}
            onPress={() => onPerson(r.person)}
            style={({ pressed }) => [styles.tr, styles.td, pressed ? styles.pressed : null]}
          >
            <Text style={[styles.person, styles.personCol]} numberOfLines={1}>
              {r.person.name}
            </Text>
            {r.cells.map((c, i) => {
              const look = cellLook(c);
              return (
                <View key={model.weeks[i].fromKey} style={[weekCol(model.weeks[i]), styles.numCell, styles.cell, look.box]}>
                  <Text style={[styles.cellText, c.state === 'nohours' ? styles.muted : null, tabular]}>{look.text}</Text>
                  {look.word ? <Text style={[styles.cellWord, look.wordStyle]}>{look.word}</Text> : null}
                </View>
              );
            })}
            <Text style={[styles.total, styles.totalCol, tabular]}>{formatHours(r.approved)}</Text>
            <Text style={[styles.soft, styles.totalCol, tabular]}>{r.pending ? formatHours(r.pending) : '—'}</Text>
          </Pressable>
        ))}
        <View style={[styles.tr, styles.tf]}>
          <Text style={[styles.person, styles.personCol]}>Everyone, approved</Text>
          {model.weekTotals.map((m, i) => (
            <View key={model.weeks[i].fromKey} style={[weekCol(model.weeks[i]), styles.numCell, styles.cellPad]}>
              <Text style={[styles.cellText, tabular]}>{formatHours(m)}</Text>
            </View>
          ))}
          <Text style={[styles.total, styles.totalCol, tabular]}>{formatHours(model.approved)}</Text>
          <Text style={[styles.soft, styles.totalCol, tabular]}>{formatHours(model.pending)}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

/** PHONE: a card a person, their total and a cell for each week. */
function Cards({ model, onPerson }: { model: PayrollModel; onPerson: (p: ReportPerson) => void }) {
  return (
    <View style={styles.cards} testID="payroll-cards">
      <View style={[styles.cardWeeks, styles.cardHead]} aria-hidden>
        {model.weeks.map((w) => (
          <Text key={w.fromKey} style={styles.cardWeekHead} numberOfLines={1}>
            {weekLabel(w).replace(/^[A-Z][a-z]+ /, '')}
          </Text>
        ))}
      </View>
      {model.rows.map((r) => (
        <Pressable
          key={r.person.uid}
          accessibilityRole="button"
          accessibilityLabel={`${r.person.name}: ${formatHours(r.approved)} approved hours${
            r.pending ? `, ${formatHours(r.pending)} not approved yet` : ''
          }. Show their weeks.`}
          onPress={() => onPerson(r.person)}
          style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
        >
          <View style={styles.cardTop}>
            <Text style={styles.person} numberOfLines={1}>
              {r.person.name}
            </Text>
            <Text style={[styles.total, tabular]}>{formatHours(r.approved)} h</Text>
          </View>
          {r.pending ? <Text style={styles.cardPending}>+ {formatHours(r.pending)} h not approved yet</Text> : null}
          <View style={styles.cardWeeks}>
            {r.cells.map((c, i) => {
              const look = cellLook(c);
              return (
                <View key={model.weeks[i].fromKey} style={[styles.cardCell, styles.cell, look.box]}>
                  <Text style={[styles.cardCellText, c.state === 'nohours' ? styles.muted : null, tabular]} numberOfLines={1}>
                    {look.text}
                  </Text>
                </View>
              );
            })}
          </View>
        </Pressable>
      ))}
      <View style={[styles.card, styles.cardFoot]}>
        <Text style={styles.person}>Everyone, approved</Text>
        <Text style={[styles.total, tabular]}>{formatHours(model.approved)} h</Text>
      </View>
    </View>
  );
}

function Legend() {
  const swatch = (box: object | null, label: string) => (
    <View style={styles.legendItem} key={label}>
      <View style={[styles.swatch, box]} />
      <Text style={styles.hint}>{label}</Text>
    </View>
  );
  return (
    <View style={styles.legend}>
      {swatch(null, 'Approved')}
      {swatch(styles.cWait, 'Submitted, waiting')}
      {swatch(styles.cFix, 'Rejected, back with the person')}
      {swatch(styles.cDraft, 'Not submitted')}
      {swatch(styles.cOpen, 'This week, so far')}
      <Text style={styles.hint}>Hours are decimal: 7.25 is 7 hours 15 minutes.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: t.text.secondary },
  muted: { color: t.text.muted },
  pressed: { backgroundColor: t.bg.inset },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  ready: {
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    borderLeftWidth: 4,
    borderLeftColor: t.border.strong,
    padding: spacing(4),
    gap: spacing(3),
  },
  readyOk: { borderLeftColor: t.feedback.success },
  readyWait: { borderLeftColor: t.feedback.warning },
  readyHead: { fontSize: 18, fontWeight: '700', color: t.text.primary },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(6) },
  todo: { gap: spacing(1), borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border.subtle, paddingTop: spacing(3) },
  todoHead: { fontSize: 13, fontWeight: '700', color: t.text.secondary, letterSpacing: 0.8, textTransform: 'uppercase' },
  todoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), paddingVertical: spacing(2), paddingHorizontal: spacing(1), borderRadius: 8, minHeight: 52 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  todoText: { flex: 1, minWidth: 0, gap: 2 },
  todoName: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  todoWeek: { fontWeight: '400', color: t.text.secondary },
  todoHours: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  gridScroll: { flexGrow: 1 },
  grid: {
    flexGrow: 1,
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    overflow: 'hidden',
  },
  tr: { flexDirection: 'row', alignItems: 'stretch', gap: spacing(1), paddingHorizontal: spacing(3) },
  th: { paddingVertical: spacing(2), borderBottomWidth: 1, borderBottomColor: t.border.subtle },
  td: { paddingVertical: spacing(1), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border.subtle, minHeight: 48 },
  tf: { paddingVertical: spacing(3), backgroundColor: t.bg.inset },
  thText: { fontSize: 12, fontWeight: '700', color: t.text.secondary, textAlign: 'right' },
  thSub: { fontSize: 11, color: t.text.muted, textAlign: 'right' },
  personCol: { flexGrow: 1.6, flexBasis: 0, minWidth: 170, textAlign: 'left', alignSelf: 'center' },
  totalCol: { flexGrow: 1, flexBasis: 0, minWidth: 96, textAlign: 'right', alignSelf: 'center' },
  numCell: { alignItems: 'flex-end', justifyContent: 'center' },
  cell: { borderRadius: 6, paddingHorizontal: spacing(2), paddingVertical: spacing(1) },
  // The heading and the foot over and under a cell, its figures on the same edge.
  cellPad: { paddingHorizontal: spacing(2) },
  cellText: { fontSize: 14, color: t.text.primary },
  cellWord: { fontSize: 11, color: t.text.secondary },
  cWait: { backgroundColor: t.bg.goldSoft },
  cFix: { backgroundColor: t.bg.dangerSoft },
  cDraft: { backgroundColor: t.bg.inset },
  cOpen: { borderWidth: 1, borderStyle: 'dashed', borderColor: t.border.strong },
  wWait: { color: t.accent.goldText, fontWeight: '600' },
  wFix: { color: t.text.danger, fontWeight: '600' },
  person: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: t.text.primary },
  total: { fontSize: 15, fontWeight: '700', color: t.text.primary },
  soft: { fontSize: 14, color: t.text.secondary },
  cards: { gap: spacing(2) },
  card: {
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    padding: spacing(3),
    gap: spacing(2),
  },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: t.bg.inset },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing(2) },
  cardPending: { fontSize: 13, color: t.accent.goldText, marginTop: -spacing(1) },
  cardWeeks: { flexDirection: 'row', gap: 4 },
  // Over the cells inside the cards: their padding and border.
  cardHead: { paddingHorizontal: spacing(3) + 1 },
  cardWeekHead: { flex: 1, flexBasis: 0, fontSize: 11, color: t.text.secondary, textAlign: 'center' },
  cardCell: { flex: 1, flexBasis: 0, minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  cardCellText: { fontSize: 12, color: t.text.primary },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3), alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  swatch: { width: 14, height: 14, borderRadius: 3, borderWidth: 1, borderColor: t.border.subtle },
});
