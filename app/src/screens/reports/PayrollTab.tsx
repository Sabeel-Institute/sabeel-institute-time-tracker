import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  addMonths,
  cardLine,
  formatHours,
  indexReport,
  monthName,
  monthOf,
  monthTitle,
  payroll,
  readiness,
  STATE,
  waitingEarlier,
  weekLabel,
  withEveryone,
  type Cell,
  type PayrollRow,
  type ReportPerson,
  type ReportWeeks,
  type Urgency,
  type Week,
} from '@sabeel/shared';
import type { RootStackParamList } from '../../nav';
import { dayOfHere } from '../../reporting';
import { Button, Empty, ErrorText, Spinner } from '../../components/ui';
import { Icon } from '../../icons';
import { useLayout } from '../../theme/layout';
import { getTheme, spacing } from '../../theme';
import { ExportSheet } from './ExportSheet';
import { Kpi, Meter, Stepper, tabular } from './parts';

const t = getTheme();

/** A week's box: plain when approved, coloured and named when not. */
function cellLook(c: Cell): { text: string; word: string; box: object | null; textStyle: object | null } {
  const h = formatHours(c.minutes);
  switch (c.state) {
    case 'approved':
      return { text: h, word: '', box: null, textStyle: null };
    case 'submitted':
      return { text: h, word: 'Submitted', box: styles.cWait, textStyle: null };
    case 'stuck':
      return { text: h, word: 'No approver', box: styles.cStuck, textStyle: styles.onFill };
    case 'rejected':
      return { text: h, word: 'Rejected', box: styles.cFix, textStyle: styles.tFix };
    case 'draft':
      return { text: h, word: 'Not submitted', box: styles.cDraft, textStyle: null };
    case 'open':
      return { text: h, word: 'So far', box: styles.cOpen, textStyle: null };
    case 'nohours':
      return { text: '—', word: '', box: null, textStyle: styles.muted };
    case 'before':
    case 'future':
      return { text: '', word: '', box: null, textStyle: null };
  }
}

/** A card's tab and outline, by the most urgent week it has. */
function tabLook(u: Urgency): { tab: object; label: object; outline: object } {
  switch (u) {
    case 'stuck':
      return { tab: styles.stuckTab, label: styles.tabOnFill, outline: styles.stuckOutline };
    case 'rejected':
      return { tab: styles.fixTab, label: styles.fixTabText, outline: styles.fixOutline };
    case 'draft':
      return { tab: styles.draftTab, label: styles.tabOnFill, outline: styles.draftOutline };
    case 'submitted':
      return { tab: styles.waitTab, label: styles.tabOnFill, outline: styles.waitOutline };
  }
}

/**
 * PAYROLL: one month, the approved hours each person worked, and who holds it
 * up. Each person is a card; one whose month is not done wears a coloured tab
 * and outline naming its most urgent week, and comes first. A card opens the
 * person's weeks at this month.
 */
export function PayrollTab({
  month,
  onMonth,
  todayKey,
  data,
  dataFrom,
  people,
  eligible,
  activityName,
  error,
  onRetry,
}: {
  month: string;
  onMonth: (m: string) => void;
  todayKey: string;
  /** The month's weeks, and maybe months before it: from `dataFrom`. */
  data: ReportWeeks | undefined;
  /** 'YYYY-MM': the first month `data` holds. */
  dataFrom: string;
  people: ReportPerson[] | undefined;
  /** Who may approve now (useApproverUids). */
  eligible: ReadonlySet<string> | undefined;
  activityName: (id: string) => string;
  error: string | null;
  onRetry: () => void;
}) {
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { isWide } = useLayout();
  const [exporting, setExporting] = useState(false);

  const model = useMemo(() => {
    if (!data || !people || !eligible) return null;
    const index = indexReport(data, eligible);
    const everyone = withEveryone(people, data);
    const p = payroll(index, everyone, month, todayKey);
    return { index, everyone, p, ready: readiness(p), earlier: waitingEarlier(index, everyone, dataFrom, month, todayKey) };
  }, [data, dataFrom, people, eligible, month, todayKey]);
  const scope = useMemo(
    () => (model ? { index: model.index, people: model.everyone, weeks: model.p.weeks, activityId: null, activityName } : null),
    [model, activityName],
  );

  const name = monthName(month);
  const nameOf = (uid: string) => people?.find((x) => x.uid === uid)?.name.split(' ')[0] ?? 'someone';
  const openPerson = (person: ReportPerson) =>
    nav.navigate('PersonDetail', { uid: person.uid, displayName: person.name, month });

  const weeksSub = model
    ? `${weekLabel({ fromKey: model.p.weeks[0].fromKey, toKey: model.p.weeks[model.p.weeks.length - 1].toKey })} · ${model.p.weeks.length} weeks`
    : ' ';
  const earlier = model?.earlier;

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
      {error && model ? <Button label="Try again" onPress={onRetry} /> : null}
      {!model ? (
        error && !data ? (
          <Button label="Try again" onPress={onRetry} />
        ) : (
          <Spinner label={`Adding up ${name}…`} />
        )
      ) : (
        <>
          <View style={styles.actions}>
            <Button label="Download for payroll" onPress={() => setExporting(true)} />
          </View>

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
            {earlier && earlier.oldest ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${earlier.weeks} ${earlier.weeks === 1 ? 'week' : 'weeks'} from earlier months still waiting. Go to ${monthTitle(earlier.oldest)}.`}
                onPress={() => onMonth(earlier.oldest as string)}
                style={({ pressed }) => [styles.earlier, pressed ? styles.pressed : null]}
                testID="payroll-earlier"
              >
                <Text style={styles.earlierText}>
                  <Text style={styles.strong}>
                    {earlier.weeks} {earlier.weeks === 1 ? 'week' : 'weeks'} from {earlierWords(earlier.oldest, month)}
                  </Text>{' '}
                  still waiting
                </Text>
                <Icon name="chevron-right" size={22} color={t.text.accent} />
              </Pressable>
            ) : null}
          </View>

          {model.p.rows.length === 0 ? (
            <Empty>Nobody logged hours in {name}.</Empty>
          ) : (
            <>
              <Legend />
              {isWide ? (
                <Grid model={model.p} line={(r) => cardLine(model.p, r, nameOf, dayOfHere)} onPerson={openPerson} />
              ) : (
                <Cards model={model.p} line={(r) => cardLine(model.p, r, nameOf, dayOfHere)} onPerson={openPerson} />
              )}
            </>
          )}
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

/** 'October', or 'August to October' when the weeks reach further back. */
function earlierWords(oldest: string, month: string): string {
  const last = addMonths(month, -1);
  return oldest === last ? monthName(oldest) : `${monthName(oldest)} to ${monthName(last)}`;
}

type PayrollModel = ReturnType<typeof payroll>;

type RowsProps = {
  model: PayrollModel;
  /** What the row says about the weeks holding it up (cardLine). */
  line: (r: PayrollRow) => string;
  onPerson: (p: ReportPerson) => void;
};

/** What a screen reader hears for a person: the totals, what holds them up, and what a tap does. */
function rowLabel(r: PayrollRow, line: string): string {
  const pending = r.pending ? `, ${formatHours(r.pending)} not approved yet` : '';
  const held = r.urgency ? `. ${STATE[r.urgency].label}: ${line}` : '';
  return `${r.person.name}: ${formatHours(r.approved)} approved hours${pending}${held}. Show their weeks.`;
}

/** The coloured tab over a card or beside a name: its most urgent week's state. */
function Tab({ urgency, inline }: { urgency: Urgency; inline?: boolean }) {
  const look = tabLook(urgency);
  return (
    <View style={[inline ? styles.tabInline : styles.tab, look.tab]}>
      <Text style={[styles.tabText, look.label]} numberOfLines={1}>
        {STATE[urgency].label}
      </Text>
    </View>
  );
}

/** WIDE: people down, weeks across, totals at the end and the foot. */
function Grid({ model, line, onPerson }: RowsProps) {
  const [room, setRoom] = useState(0);
  // As wide as the screen, or wider and scrolled sideways when the columns'
  // least widths do not fit. Left to itself inside the scroller, the table
  // takes the width of its content on one line.
  const least =
    PERSON_MIN +
    model.weeks.reduce((sum, w) => sum + weekMin(w), 0) +
    2 * TOTAL_MIN +
    (model.weeks.length + 2) * COL_GAP +
    2 * TABLE_INSET +
    2 * TABLE_EDGE;
  return (
    <ScrollView horizontal onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      <View style={[styles.grid, { width: Math.max(room, least) }]} testID="payroll-grid">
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
        <View style={styles.gridRows}>
          {model.rows.map((r) => {
            const says = r.urgency ? line(r) : '';
            return (
              <Pressable
                key={r.person.uid}
                accessibilityRole="button"
                accessibilityLabel={rowLabel(r, says)}
                onPress={() => onPerson(r.person)}
                style={({ pressed }) => [
                  styles.tr,
                  styles.td,
                  r.urgency ? tabLook(r.urgency).outline : styles.done,
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={[styles.personCol, styles.personCell]}>
                  <Text style={styles.person} numberOfLines={1}>
                    {r.person.name}
                  </Text>
                  {r.urgency ? <Tab urgency={r.urgency} inline /> : null}
                  {says ? <Text style={styles.line}>{says}</Text> : null}
                </View>
                {r.cells.map((c, i) => {
                  const look = cellLook(c);
                  return (
                    <View key={model.weeks[i].fromKey} style={[weekCol(model.weeks[i]), styles.numCell, styles.cell, look.box]}>
                      <Text style={[styles.cellText, look.textStyle, tabular]}>{look.text}</Text>
                      {look.word ? <Text style={[styles.cellWord, look.textStyle]}>{look.word}</Text> : null}
                    </View>
                  );
                })}
                <Text style={[styles.total, styles.totalCol, tabular]}>{formatHours(r.approved)}</Text>
                <Text style={[styles.soft, styles.totalCol, tabular]}>{r.pending ? formatHours(r.pending) : '—'}</Text>
              </Pressable>
            );
          })}
        </View>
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

/** PHONE: a card a person, their total and a box for each week. */
function Cards({ model, line, onPerson }: RowsProps) {
  return (
    <View style={styles.cards} testID="payroll-cards">
      <View style={[styles.cardWeeks, styles.cardHead]} aria-hidden>
        {model.weeks.map((w) => (
          <Text key={w.fromKey} style={styles.cardWeekHead} numberOfLines={1}>
            {weekLabel(w).replace(/^[A-Z][a-z]+ /, '')}
          </Text>
        ))}
      </View>
      {model.rows.map((r) => {
        const says = r.urgency ? line(r) : '';
        return (
          <Pressable
            key={r.person.uid}
            accessibilityRole="button"
            accessibilityLabel={rowLabel(r, says)}
            onPress={() => onPerson(r.person)}
            style={styles.cardWrap}
          >
            {({ pressed }) => (
              <>
                {r.urgency ? <Tab urgency={r.urgency} /> : null}
                <View
                  style={[
                    styles.card,
                    r.urgency ? [styles.cardHeld, tabLook(r.urgency).outline] : null,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View style={styles.cardTop}>
                    <Text style={styles.person} numberOfLines={1}>
                      {r.person.name}
                    </Text>
                    <Text style={[styles.total, tabular]}>{formatHours(r.approved)} h</Text>
                  </View>
                  {r.pending ? <Text style={styles.cardPending}>+ {formatHours(r.pending)} h not approved yet</Text> : null}
                  {says ? <Text style={styles.line}>{says}</Text> : null}
                  <View style={styles.cardWeeks}>
                    {r.cells.map((c, i) => {
                      const look = cellLook(c);
                      return (
                        <View key={model.weeks[i].fromKey} style={[styles.cardCell, styles.cell, look.box]}>
                          <Text style={[styles.cardCellText, look.textStyle, tabular]} numberOfLines={1}>
                            {look.text}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            )}
          </Pressable>
        );
      })}
      <View style={[styles.card, styles.cardFoot]}>
        <Text style={styles.person}>Everyone, approved</Text>
        <Text style={[styles.total, tabular]}>{formatHours(model.approved)} h</Text>
      </View>
    </View>
  );
}

/** What the colours mean, above the people. */
function Legend() {
  return (
    <View style={styles.legendBox} testID="payroll-legend">
      <Text style={styles.legendHead}>What the colours mean</Text>
      <View style={styles.legend}>
        <Tab urgency="stuck" inline />
        <Tab urgency="rejected" inline />
        <Tab urgency="draft" inline />
        <Tab urgency="submitted" inline />
        <View style={[styles.tabInline, styles.plainTab]}>
          <Text style={[styles.tabText, styles.plainTabText]}>No tab: all approved</Text>
        </View>
      </View>
      <Text style={styles.hint}>
        Each week’s box takes the same colour; this week has a dashed edge. Hours are decimal: 7.25 is 7 hours 15 minutes.
      </Text>
    </View>
  );
}

/** The space round the table's rows, and the width of a row's coloured outline. */
const ROW_GAP = spacing(1.5);
const ROW_EDGE = 2;
/** The columns' least widths, and what the table's width is made of. */
const PERSON_MIN = 180;
const TOTAL_MIN = 96;
const COL_GAP = spacing(1);
const TABLE_INSET = spacing(3) + ROW_GAP + ROW_EDGE;
const TABLE_EDGE = 1;
const weekMin = (w: Week) => (w.days < 4 ? 72 : 88);
const weekCol = (w: Week) => ({ flexGrow: 1, flexBasis: 0, minWidth: weekMin(w) });

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: t.text.secondary },
  muted: { color: t.text.muted },
  strong: { fontWeight: '700' },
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
  earlier: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2),
    minHeight: 44,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: t.border.subtle,
    paddingTop: spacing(2),
    borderRadius: 8,
  },
  earlierText: { flex: 1, minWidth: 0, fontSize: 14, color: t.text.primary },
  legendBox: { gap: spacing(2) },
  legendHead: { fontSize: 12, fontWeight: '700', color: t.text.secondary, letterSpacing: 0.8, textTransform: 'uppercase' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  // A card's tab sits on its top edge, joined to the outline below it.
  tab: { alignSelf: 'flex-start', borderTopLeftRadius: 8, borderTopRightRadius: 8, paddingHorizontal: spacing(3), paddingVertical: 5 },
  tabInline: { alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: spacing(2), paddingVertical: 3 },
  tabText: { fontSize: 12, fontWeight: '700' },
  tabOnFill: { color: t.text.inverse },
  stuckTab: { backgroundColor: t.feedback.danger },
  fixTab: { backgroundColor: t.bg.dangerSoft, borderWidth: 2, borderColor: t.feedback.danger },
  fixTabText: { color: t.text.danger },
  draftTab: { backgroundColor: t.text.secondary },
  waitTab: { backgroundColor: t.accent.goldText },
  plainTab: { borderWidth: 1, borderColor: t.border.subtle },
  plainTabText: { fontWeight: '400', color: t.text.secondary },
  stuckOutline: { borderColor: t.feedback.danger, backgroundColor: t.bg.dangerSoft },
  fixOutline: { borderColor: t.feedback.danger },
  draftOutline: { borderColor: t.text.secondary },
  waitOutline: { borderColor: t.feedback.warning },
  line: { fontSize: 13, color: t.text.primary },
  grid: {
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: TABLE_EDGE,
    borderColor: t.border.subtle,
    overflow: 'hidden',
  },
  gridRows: { gap: spacing(1.5), padding: ROW_GAP },
  tr: { flexDirection: 'row', alignItems: 'stretch', gap: COL_GAP, paddingHorizontal: spacing(3) },
  // The heading and the foot sit as far in as a row's content, so the columns line up.
  th: { paddingHorizontal: TABLE_INSET, paddingVertical: spacing(2), borderBottomWidth: 1, borderBottomColor: t.border.subtle },
  td: { paddingVertical: spacing(1.5), minHeight: 52, borderRadius: 10, borderWidth: ROW_EDGE, borderColor: 'transparent' },
  done: { borderRadius: 0, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border.subtle },
  tf: { paddingHorizontal: TABLE_INSET, paddingVertical: spacing(3), backgroundColor: t.bg.inset },
  thText: { fontSize: 12, fontWeight: '700', color: t.text.secondary, textAlign: 'right' },
  thSub: { fontSize: 11, color: t.text.secondary, textAlign: 'right' },
  personCol: { flexGrow: 1.6, flexBasis: 0, minWidth: PERSON_MIN, maxWidth: 320, textAlign: 'left', alignSelf: 'center' },
  personCell: { gap: 4, paddingVertical: spacing(1) },
  totalCol: { flexGrow: 1, flexBasis: 0, minWidth: TOTAL_MIN, textAlign: 'right', alignSelf: 'center' },
  numCell: { alignItems: 'flex-end', justifyContent: 'center' },
  cell: { borderRadius: 6, paddingHorizontal: spacing(2), paddingVertical: spacing(1) },
  // The heading and the foot over and under a cell, its figures on the same edge.
  cellPad: { paddingHorizontal: spacing(2) },
  cellText: { fontSize: 14, color: t.text.primary },
  cellWord: { fontSize: 11, color: t.text.secondary },
  cWait: { backgroundColor: t.bg.goldSoft },
  cStuck: { backgroundColor: t.feedback.danger },
  cFix: { backgroundColor: t.bg.dangerSoft },
  cDraft: { backgroundColor: t.bg.inset },
  cOpen: { borderWidth: 1, borderStyle: 'dashed', borderColor: t.border.strong },
  onFill: { color: t.text.inverse, fontWeight: '700' },
  tFix: { color: t.text.danger, fontWeight: '600' },
  person: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: t.text.primary },
  total: { fontSize: 15, fontWeight: '700', color: t.text.primary },
  soft: { fontSize: 14, color: t.text.secondary },
  cards: { gap: spacing(3) },
  cardWrap: { alignItems: 'stretch' },
  card: {
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    padding: spacing(3),
    gap: spacing(2),
  },
  cardHeld: { borderWidth: 2, borderTopLeftRadius: 0 },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: t.bg.inset },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing(2) },
  cardPending: { fontSize: 13, color: t.accent.goldText, marginTop: -spacing(1) },
  cardWeeks: { flexDirection: 'row', gap: 4 },
  // Over the boxes inside the cards: their padding and border.
  cardHead: { paddingHorizontal: spacing(3) + 2 },
  cardWeekHead: { flex: 1, flexBasis: 0, fontSize: 11, color: t.text.secondary, textAlign: 'center' },
  cardCell: { flex: 1, flexBasis: 0, minHeight: 32, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  cardCellText: { fontSize: 12, color: t.text.primary },
});
