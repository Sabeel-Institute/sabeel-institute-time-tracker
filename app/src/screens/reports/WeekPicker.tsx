import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { monthName, parseDayKey, presetOf, rangeWords, weekDays, weekLabel, type RangePreset, type Week, type WeekRange } from '@sabeel/shared';
import { Sheet } from '../../components/Sheet';
import { Button, Chips } from '../../components/ui';
import { getTheme, spacing } from '../../theme';

const t = getTheme();

/** The months of `weeks`, each with the indexes of its weeks. */
function monthsOf(weeks: Week[]): { month: string; indexes: number[] }[] {
  const out: { month: string; indexes: number[] }[] = [];
  weeks.forEach((w, i) => {
    const last = out[out.length - 1];
    if (last?.month === w.month) last.indexes.push(i);
    else out.push({ month: w.month, indexes: [i] });
  });
  return out;
}

/**
 * Choosing weeks: the first, then the last, or a month's name for all of it.
 * `anchor` is the first week while the last is still to come.
 */
function useChoosing(range: WeekRange, onChange: (r: WeekRange) => void) {
  const [anchor, setAnchor] = useState<number | null>(null);
  return {
    anchor,
    pickWeek(i: number) {
      if (anchor === null) {
        setAnchor(i);
        onChange({ from: i, to: i });
      } else {
        setAnchor(null);
        onChange({ from: Math.min(anchor, i), to: Math.max(anchor, i) });
      }
    },
    /** A common choice: it replaces a first week still waiting for its last. */
    pickPreset(presets: RangePreset[], id: string) {
      const p = presets.find((x) => x.id === id);
      if (!p) return;
      setAnchor(null);
      onChange({ from: p.from, to: p.to, preset: p.id });
    },
    pickMonth(indexes: number[], weeks: Week[]) {
      const started = indexes.filter((i) => !weeks[i].future);
      if (!started.length) return;
      setAnchor(null);
      onChange({ from: started[0], to: started[started.length - 1] });
    },
    hint: anchor === null
      ? 'Choose the first week, then the last. Or choose a month for all of it.'
      : 'Now choose the last week.',
    inRange: (i: number) => i >= range.from && i <= range.to,
  };
}

const presetValue = (presets: RangePreset[], r: WeekRange) => presetOf(presets, r) ?? 'custom';

/**
 * ON A WIDE SCREEN: the months in a strip, each week a button over a small bar
 * of its hours, so the shape of the year is in view while choosing.
 */
export function WeekStrip({
  weeks,
  range,
  onChange,
  presets,
  weekMinutes,
}: {
  weeks: Week[];
  range: WeekRange;
  onChange: (r: WeekRange) => void;
  presets: RangePreset[];
  /** Hours each week, for the small bars. */
  weekMinutes: number[];
}) {
  const c = useChoosing(range, onChange);
  const perDay = weekMinutes.map((m, i) => m / weeks[i].days);
  const scroller = useRef<ScrollView>(null);
  const [viewport, setViewport] = useState(0);
  const [contentW, setContentW] = useState(0);
  const [scrollX, setScrollX] = useState(Number.POSITIVE_INFINITY);
  const [monthX, setMonthX] = useState<Record<string, number>>({});
  const [weekBox, setWeekBox] = useState<Record<number, { x: number; w: number }>>({});
  // Start at the recent end, and clamp a stale offset after a resize before it
  // selects a window that no longer exists.
  const maxScroll = Math.max(0, contentW - viewport);
  const offsetX = Number.isFinite(scrollX) ? Math.min(Math.max(0, scrollX), maxScroll) : maxScroll;
  const windowLeft = offsetX;
  const windowRight = offsetX + viewport;
  const measured = Object.keys(weekBox).length > 0;

  /**
   * Scale the mini-bars to the weeks IN VIEW, not the whole year. One tall week
   * far to the left of the recent end used to pin every bar's scale even while
   * scrolled off screen, flattening the visible weeks to tiny slivers. A week
   * counts while it is wholly or partly in the window, so a tall bar raises the
   * scale as it slides in; bars outside the window stay clamped to their track.
   */
  let peak = 0;
  if (viewport > 0 && measured) {
    for (let i = 0; i < weeks.length; i += 1) {
      const box = weekBox[i];
      const x = monthX[weeks[i].month];
      if (!box || x === undefined) continue;
      const left = x + box.x;
      const right = left + box.w;
      if (right >= windowLeft - 0.5 && left <= windowRight + 0.5) {
        peak = Math.max(peak, perDay[i]);
      }
    }
  } else {
    peak = Math.max(0, ...perDay);
  }
  const max = Math.max(1, peak);

  return (
    <View style={styles.gap}>
      <Chips
        label="Common choices"
        value={presetValue(presets, range)}
        options={presets.map((p) => ({ value: p.id, label: p.label }))}
        onChange={(id) => c.pickPreset(presets, id)}
      />
      <ScrollView
        ref={scroller}
        testID="week-strip"
        horizontal
        contentContainerStyle={styles.strip}
        scrollEventThrottle={32}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          setViewport((prev) => (prev === w ? prev : w));
        }}
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          setScrollX((prev) => (prev === x ? prev : x));
        }}
        // Today's end of the year in view first.
        onContentSizeChange={(w) => {
          setContentW((prev) => (prev === w ? prev : w));
          scroller.current?.scrollToEnd({ animated: false });
          setScrollX(Math.max(0, w - viewport));
        }}
      >
        {monthsOf(weeks).map(({ month, indexes }) => (
          <View
            key={month}
            style={[styles.stripMonth, { flexGrow: indexes.length }]}
            onLayout={(e) => {
              const x = e.nativeEvent.layout.x;
              setMonthX((prev) => (prev[month] === x ? prev : { ...prev, [month]: x }));
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`All of ${monthName(month)}`}
              onPress={() => c.pickMonth(indexes, weeks)}
              style={({ pressed }) => [styles.monthBtn, pressed ? styles.pressed : null]}
            >
              <Text style={styles.monthText}>{monthName(month).slice(0, 3)}</Text>
            </Pressable>
            <View style={styles.stripWeeks}>
              {indexes.map((i) => {
                const w = weeks[i];
                const on = c.inRange(i);
                const end = i === range.from || i === range.to;
                return (
                  <Pressable
                    key={w.fromKey}
                    testID={`week-${w.fromKey}`}
                    accessibilityRole="button"
                    aria-pressed={on}
                    accessibilityLabel={`Week ${w.weekNo} of ${monthName(month)}, ${weekLabel(w)}${w.future ? ', not yet' : ''}`}
                    disabled={w.future}
                    onPress={() => c.pickWeek(i)}
                    onLayout={(e) => {
                      const { x, width } = e.nativeEvent.layout;
                      setWeekBox((prev) => {
                        const current = prev[i];
                        return current && current.x === x && current.w === width
                          ? prev
                          : { ...prev, [i]: { x, w: width } };
                      });
                    }}
                    style={({ pressed }) => [
                      styles.stripWeek,
                      on ? styles.weekIn : null,
                      on && end ? styles.weekEnd : null,
                      c.anchor === i ? styles.weekAnchor : null,
                      w.future ? styles.weekFuture : null,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <View style={styles.miniTrack}>
                      <View
                        testID={`week-fill-${w.fromKey}`}
                        style={[
                          styles.miniFill,
                          on && end ? styles.miniFillEnd : null,
                          {
                            height: `${Math.min(100, Math.max(0, Math.round((perDay[i] / max) * 100)))}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text style={[styles.dayNo, on && end ? styles.dayNoEnd : null]}>{parseDayKey(w.fromKey).d}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <Text style={styles.hint}>{c.hint}</Text>
    </View>
  );
}

/**
 * ON A PHONE: a sheet of months, newest first, each a row of its weeks. The
 * choice is a draft until "Show these weeks"; mount it only while open, so
 * each opening starts from what the screen shows.
 */
export function WeekSheet({
  onClose,
  weeks,
  range,
  onApply,
  presets,
}: {
  onClose: () => void;
  weeks: Week[];
  range: WeekRange;
  onApply: (r: WeekRange) => void;
  presets: RangePreset[];
}) {
  const [draft, setDraft] = useState(range);
  const c = useChoosing(draft, setDraft);
  const words = rangeWords(weeks[draft.from], weeks[draft.to]);
  return (
    <Sheet visible title="Choose weeks" onClose={onClose} closeAt="corner">
      <Chips
        label="Common choices"
        value={presetValue(presets, draft)}
        options={presets.map((p) => ({ value: p.id, label: p.label }))}
        onChange={(id) => c.pickPreset(presets, id)}
      />
      <View style={styles.chosen}>
        <Text style={styles.chosenWords}>{words.words}</Text>
        <Text style={styles.hint}>
          {words.dates} · {draft.to - draft.from + 1} {draft.to === draft.from ? 'week' : 'weeks'}
        </Text>
      </View>
      <Text style={styles.hint}>{c.hint}</Text>
      {monthsOf(weeks)
        .reverse()
        .map(({ month, indexes }) => (
          <View key={month} style={styles.listMonth}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`All of ${monthName(month)} ${month.slice(0, 4)}`}
              onPress={() => c.pickMonth(indexes, weeks)}
              style={({ pressed }) => [styles.listMonthBtn, pressed ? styles.pressed : null]}
            >
              <Text style={styles.listMonthText}>
                {monthName(month)} {month.slice(0, 4)}
              </Text>
            </Pressable>
            <View style={styles.listWeeks}>
              {indexes.map((i) => {
                const w = weeks[i];
                const on = c.inRange(i);
                const end = i === draft.from || i === draft.to;
                return (
                  <Pressable
                    key={w.fromKey}
                    accessibilityRole="button"
                    aria-pressed={on}
                    accessibilityLabel={`Week ${w.weekNo} of ${monthName(month)}, ${weekLabel(w)}${w.future ? ', not yet' : ''}`}
                    disabled={w.future}
                    onPress={() => c.pickWeek(i)}
                    style={({ pressed }) => [
                      styles.listWeek,
                      on ? styles.weekIn : null,
                      on && end ? styles.weekEnd : null,
                      c.anchor === i ? styles.weekAnchor : null,
                      w.future ? styles.weekFuture : null,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text style={[styles.listWeekText, on && end ? styles.dayNoEnd : null]}>
                      {weekDays(w)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      <Button
        label="Show these weeks"
        block
        onPress={() => {
          onApply(draft);
          onClose();
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing(3) },
  pressed: { opacity: 0.8 },
  hint: { fontSize: 13, color: t.text.secondary },
  strip: { flexDirection: 'row', gap: spacing(2), paddingBottom: spacing(1), minWidth: '100%' },
  stripMonth: { gap: spacing(1), minWidth: 120 },
  monthBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing(1), borderRadius: 6 },
  monthText: { fontSize: 13, fontWeight: '700', color: t.text.secondary },
  stripWeeks: { flexDirection: 'row', gap: 3 },
  stripWeek: {
    flex: 1,
    minWidth: 28,
    minHeight: 64,
    borderRadius: 6,
    paddingVertical: spacing(1),
    alignItems: 'center',
    gap: spacing(1),
    borderWidth: 1,
    borderColor: 'transparent',
  },
  weekIn: { backgroundColor: t.bg.accentSoft },
  weekEnd: { backgroundColor: t.accent.base },
  weekAnchor: { borderColor: t.accent.base },
  weekFuture: { opacity: 0.4 },
  miniTrack: { width: 10, flex: 1, justifyContent: 'flex-end' },
  miniFill: { width: '100%', backgroundColor: t.border.strong, borderRadius: 2 },
  miniFillEnd: { backgroundColor: t.accent.onAccentMuted },
  dayNo: { fontSize: 12, fontWeight: '600', color: t.text.secondary },
  dayNoEnd: { color: t.accent.onAccent },
  chosen: { gap: 2 },
  chosenWords: { fontSize: 17, fontWeight: '700', color: t.text.primary },
  listMonth: { gap: spacing(1.5) },
  listMonthBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing(1), borderRadius: 6 },
  listMonthText: { fontSize: 14, fontWeight: '700', color: t.text.primary },
  listWeeks: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  listWeek: {
    flexGrow: 1,
    flexBasis: 38,
    minWidth: 38,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.border.subtle,
    backgroundColor: t.bg.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  listWeekText: { fontSize: 12, fontWeight: '600', color: t.text.primary },
});
