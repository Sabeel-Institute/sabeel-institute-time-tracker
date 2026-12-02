import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatHours, hourTicks, weekDays, weekLabel, monthName, type WeekSum } from '@sabeel/shared';
import { IconButton } from '../../components/ui';
import { getTheme, spacing } from '../../theme';

const t = getTheme();

/** Figures line up on the point down a column. */
export const tabular = { fontVariant: ['tabular-nums' as const] };

/** A figure in hours with what it counts under it. `soft` for hours that do not count. */
export function Kpi({ minutes, label, soft, big }: { minutes: number; label: string; soft?: boolean; big?: boolean }) {
  return (
    <View style={styles.kpi}>
      <Text style={[styles.kpiValue, big ? styles.kpiBig : null, soft ? styles.kpiSoft : null, tabular]}>
        {formatHours(minutes)}
        <Text style={styles.kpiUnit}> h</Text>
      </Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

/** A count with what it counts under it. */
export function Count({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={[styles.kpiValue, tabular]}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

/** A tile around a Kpi or Count. */
export function Tile({ children, hero }: { children: ReactNode; hero?: boolean }) {
  return <View style={[styles.tile, hero ? styles.tileHero : null]}>{children}</View>;
}

/** How far along something is, as a filled track. */
export function Meter({ ratio, label }: { ratio: number; label: string }) {
  return (
    <View style={styles.meter} accessibilityRole="progressbar" accessibilityLabel={label}>
      <View style={[styles.meterFill, { width: `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%` }]} />
    </View>
  );
}

/** ‹ November 2026 › with a line under the title. */
export function Stepper({
  title,
  sub,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
}: {
  title: string;
  sub: string;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  prevLabel: string;
  nextLabel: string;
}) {
  return (
    <View style={styles.stepper}>
      <IconButton icon="chevron-left" label={prevLabel} onPress={() => onPrev?.()} disabled={!onPrev} />
      <View style={styles.stepperText}>
        <Text style={styles.stepperTitle} role="heading" aria-level={2}>
          {title}
        </Text>
        <Text style={styles.stepperSub}>{sub}</Text>
      </View>
      <IconButton icon="chevron-right" label={nextLabel} onPress={() => onNext?.()} disabled={!onNext} />
    </View>
  );
}

export interface BarItem {
  key: string;
  name: string;
  minutes: number;
  /** of the whole, '23%' */
  share: string;
  /** A line under it: hours not approved yet. */
  extra?: string;
  onPress: () => void;
  accessibilityLabel: string;
}

/** A list of names with their hours, each over a bar as long as its share of the largest. */
export function BarList({ items, testID }: { items: BarItem[]; testID?: string }) {
  const max = Math.max(1, ...items.map((i) => i.minutes));
  return (
    <View style={styles.barList} testID={testID}>
      {items.map((i) => (
        <Pressable
          key={i.key}
          accessibilityRole="button"
          accessibilityLabel={i.accessibilityLabel}
          onPress={i.onPress}
          style={({ pressed }) => [styles.barItem, pressed ? styles.pressed : null]}
        >
          <View style={styles.barTop}>
            <Text style={styles.barName} numberOfLines={1}>
              {i.name}
            </Text>
            <Text style={[styles.barValue, tabular]}>{formatHours(i.minutes)} h</Text>
            <Text style={[styles.barShare, tabular]}>{i.share}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.trackFill, { width: `${(i.minutes / max) * 100}%` }]} />
          </View>
          {i.extra ? <Text style={styles.barExtra}>{i.extra}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** A bar's widest, a day at a time: a run of a few weeks is bars, not a wall. */
const BAR_PER_DAY = 12;

/**
 * Hours each week: approved in raspberry, not approved yet stacked on top in
 * gold. A bar is as wide as its week has days, so a two-day week at a month's
 * edge is narrow rather than looking like a slow week. Each bar is a button
 * that shows its own figures.
 */
export function WeekChart({
  sums,
  selected,
  onSelect,
}: {
  sums: WeekSum[];
  selected: number;
  onSelect: (i: number) => void;
}) {
  const ticks = hourTicks(Math.max(0, ...sums.map((s) => s.approved + s.pending)));
  const top = ticks[ticks.length - 1] * 60 || 1;
  const few = sums.length <= 10;
  return (
    <View>
      <View style={styles.plot}>
        <View style={styles.axis} aria-hidden>
          {[...ticks].reverse().map((v) => (
            <Text key={v} style={[styles.axisText, tabular]}>
              {v}
            </Text>
          ))}
        </View>
        <View style={styles.area}>
          {ticks.map((v, i) => (
            <View key={v} style={[styles.grid, { bottom: `${(i / (ticks.length - 1)) * 100}%` }]} />
          ))}
          <View style={styles.bars}>
            {sums.map((s, i) => {
              const on = i === selected;
              return (
                <Pressable
                  key={s.week.fromKey}
                  accessibilityRole="button"
                  aria-pressed={on}
                  accessibilityLabel={`${weekLabel(s.week)}: ${formatHours(s.approved)} hours approved${
                    s.pending ? `, ${formatHours(s.pending)} not approved yet` : ''
                  }`}
                  onPress={() => onSelect(i)}
                  style={[styles.barCol, { flexGrow: s.week.days }]}
                >
                  <View style={[styles.barStack, { maxWidth: BAR_PER_DAY * s.week.days }, on ? styles.barStackOn : null]}>
                    {s.pending ? <View style={[styles.barPending, { height: `${(s.pending / top) * 100}%` }]} /> : null}
                    <View style={[styles.barApproved, on ? styles.barApprovedOn : null, { height: `${(s.approved / top) * 100}%` }]} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={styles.xAxis} aria-hidden>
        {sums.map((s, i) => (
          <Text key={s.week.fromKey} style={[styles.xText, { flexGrow: s.week.days }]} numberOfLines={1}>
            {few ? weekDays(s.week) : s.week.weekNo === 1 || i === 0 ? monthName(s.week.month).slice(0, 3) : ''}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The chart's colours, in words. */
export function ChartKey() {
  return (
    <View style={styles.key}>
      <View style={styles.keyItem}>
        <View style={[styles.swatch, styles.barApproved]} />
        <Text style={styles.keyText}>Approved</Text>
      </View>
      <View style={styles.keyItem}>
        <View style={[styles.swatch, styles.barPending]} />
        <Text style={styles.keyText}>Not approved yet</Text>
      </View>
      <Text style={styles.keyText}>Short weeks are drawn narrower</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { backgroundColor: t.bg.inset },
  kpi: { gap: 2 },
  kpiValue: { fontSize: 24, fontWeight: '700', color: t.text.primary },
  kpiBig: { fontSize: 32, color: t.text.accent },
  kpiSoft: { color: t.text.secondary },
  kpiUnit: { fontSize: 14, fontWeight: '600', color: t.text.secondary },
  kpiLabel: { fontSize: 13, color: t.text.secondary },
  tile: {
    flexGrow: 1,
    flexBasis: 120,
    backgroundColor: t.bg.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: t.border.subtle,
    padding: spacing(4),
  },
  // Its own row on a phone, the first of four on a wide screen.
  tileHero: { borderColor: t.accent.gold, flexBasis: 260 },
  meter: { height: 8, borderRadius: 4, backgroundColor: t.bg.inset, overflow: 'hidden' },
  meterFill: { height: '100%', backgroundColor: t.feedback.success, borderRadius: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  stepperText: { flex: 1, minWidth: 0, alignItems: 'center' },
  stepperTitle: { fontSize: 20, fontWeight: '700', color: t.text.primary },
  stepperSub: { fontSize: 13, color: t.text.secondary },
  barList: { gap: spacing(1) },
  barItem: { paddingVertical: spacing(2), paddingHorizontal: spacing(2), borderRadius: 8, gap: spacing(1) },
  barTop: { flexDirection: 'row', alignItems: 'baseline', gap: spacing(2) },
  barName: { flex: 1, minWidth: 0, fontSize: 15, fontWeight: '600', color: t.text.primary },
  barValue: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  barShare: { width: 44, textAlign: 'right', fontSize: 13, color: t.text.secondary },
  barExtra: { fontSize: 13, color: t.accent.goldText },
  track: { height: 6, borderRadius: 3, backgroundColor: t.bg.inset, overflow: 'hidden' },
  trackFill: { height: '100%', backgroundColor: t.accent.base, borderRadius: 3 },
  plot: { flexDirection: 'row', height: 180, gap: spacing(2) },
  axis: { width: 32, justifyContent: 'space-between', alignItems: 'flex-end', marginVertical: -8 },
  axisText: { fontSize: 12, color: t.text.secondary },
  area: { flex: 1, position: 'relative' },
  grid: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: t.border.subtle },
  bars: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row', alignItems: 'stretch', gap: 2 },
  barCol: { flexBasis: 0, flexShrink: 1, alignItems: 'center', paddingHorizontal: 1 },
  barStack: { width: '100%', height: '100%', justifyContent: 'flex-end', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barStackOn: { backgroundColor: t.bg.inset },
  barApproved: { backgroundColor: t.accent.base, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  barApprovedOn: { backgroundColor: t.accent.hover },
  barPending: { backgroundColor: t.bg.goldSoft, borderWidth: 1, borderColor: t.accent.gold, borderBottomWidth: 0, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  xAxis: { flexDirection: 'row', marginLeft: 32 + spacing(2), marginTop: spacing(1), gap: 2 },
  xText: { flexBasis: 0, flexShrink: 1, fontSize: 11, color: t.text.secondary, textAlign: 'center' },
  key: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(4), alignItems: 'center' },
  keyItem: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  swatch: { width: 12, height: 12, borderRadius: 3, borderBottomWidth: 1 },
  keyText: { fontSize: 13, color: t.text.secondary },
});
