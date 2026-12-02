import { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  EXPORT_KINDS,
  exportFileName,
  formatHours,
  summaryCsv,
  type ExportKind,
  type ExportScope,
  type ReportPerson,
} from '@sabeel/shared';
import { Sheet } from '../../components/Sheet';
import { Button, ErrorText, Notice, SwitchRow } from '../../components/ui';
import { fetchCsv } from '../../reporting';
import { CAN_SAVE_CSV, saveCsv } from '../../saveCsv';
import { getTheme, spacing } from '../../theme';

const t = getTheme();

const PREVIEW_LINES = 5;

/**
 * Download what the screen shows, as a CSV: one line a person, a week, or an
 * activity, built from the same rows as the screen, or every entry, which the
 * server builds. Approved hours only unless asked; then the hours not approved
 * go in columns of their own and the file is named "unofficial".
 */
export function ExportSheet({
  visible,
  onClose,
  title,
  scope,
  person,
  pendingMinutes,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  scope: Omit<ExportScope, 'pending'>;
  /** The one person the screen is narrowed to, if any. */
  person: ReportPerson | null;
  /** Hours in the scope not approved yet: what a file without them leaves out. */
  pendingMinutes: number;
}) {
  const [kind, setKind] = useState<ExportKind>('person');
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const span = { fromKey: scope.weeks[0].fromKey, toKey: scope.weeks[scope.weeks.length - 1].toKey };
  const file = exportFileName(span.fromKey, span.toKey, kind, pending, person?.name);
  const csv = useMemo(
    () => (visible && kind !== 'entry' ? summaryCsv(kind, { ...scope, pending }) : null),
    [visible, kind, scope, pending],
  );
  const preview = csv === null ? null : csv.split('\n');

  const download = async () => {
    setStatus(null);
    setError(null);
    try {
      // On a phone nothing is saved, so the server is not asked for every entry.
      if (csv !== null || !CAN_SAVE_CSV) {
        setStatus(await saveCsv(file, csv ?? ''));
        return;
      }
      const all = await fetchCsv({
        ...span,
        ...(person ? { uid: person.uid } : {}),
        ...(scope.activityId ? { activityId: scope.activityId } : {}),
        ...(pending ? { includeUnapproved: true } : {}),
      });
      setStatus(await saveCsv(file, all));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Sheet visible={visible} title={title} onClose={onClose} closeAt="corner">
      <Text style={styles.label} role="heading" aria-level={3}>
        One line for each
      </Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="One line for each" style={styles.kinds}>
        {EXPORT_KINDS.map((k) => {
          const on = k.id === kind;
          return (
            <Pressable
              key={k.id}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={k.label}
              onPress={() => setKind(k.id)}
              style={({ pressed }) => [styles.kind, on ? styles.kindOn : null, pressed ? styles.pressed : null]}
            >
              <View style={[styles.radio, on ? styles.radioOn : null]}>{on ? <View style={styles.radioDot} /> : null}</View>
              <View style={styles.kindText}>
                <Text style={styles.kindLabel}>{k.label}</Text>
                <Text style={styles.kindHint}>{k.hint}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.switchBox}>
        <SwitchRow
          label="Also include hours not approved yet"
          description="In a column of their own. The file is then named “unofficial”."
          on={pending}
          onChange={setPending}
        />
      </View>
      {!pending && pendingMinutes > 0 ? (
        <Notice tone="info">
          {formatHours(pendingMinutes)} hours are not approved yet. They are left out of this file.
        </Notice>
      ) : null}
      <View style={styles.preview}>
        <Text style={styles.file}>{file}</Text>
        {preview ? (
          <Text style={styles.mono} selectable>
            {preview.slice(0, PREVIEW_LINES).join('\n')}
            {preview.length > PREVIEW_LINES ? `\n… ${preview.length - PREVIEW_LINES} more lines` : ''}
            {preview.length === 1 ? '\nNo hours to put in it.' : ''}
          </Text>
        ) : (
          <Text style={styles.hint}>The server puts this file together when you download it.</Text>
        )}
      </View>
      <Button
        label={CAN_SAVE_CSV ? 'Download CSV' : 'Downloads are on the website'}
        onPress={download}
        block
        disabled={preview?.length === 1}
      />
      {status ? <Text style={styles.hint}>{status}</Text> : null}
      <ErrorText error={error} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '700', color: t.text.secondary, letterSpacing: 0.8, textTransform: 'uppercase' },
  kinds: { gap: spacing(2) },
  kind: {
    flexDirection: 'row',
    gap: spacing(3),
    alignItems: 'flex-start',
    padding: spacing(3),
    borderRadius: 10,
    borderWidth: 1,
    borderColor: t.border.subtle,
    backgroundColor: t.bg.surface,
  },
  kindOn: { borderColor: t.accent.base, backgroundColor: t.bg.raised },
  pressed: { opacity: 0.85 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: t.border.strong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  radioOn: { borderColor: t.accent.base },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: t.accent.base },
  kindText: { flex: 1, minWidth: 0, gap: 2 },
  kindLabel: { fontSize: 15, fontWeight: '600', color: t.text.primary },
  kindHint: { fontSize: 13, color: t.text.secondary },
  switchBox: { borderRadius: 10, borderWidth: 1, borderColor: t.border.subtle, backgroundColor: t.bg.surface, overflow: 'hidden' },
  preview: { gap: spacing(1), backgroundColor: t.bg.inset, borderRadius: 8, padding: spacing(3) },
  file: { fontSize: 13, fontWeight: '700', color: t.text.primary },
  mono: {
    fontSize: 12,
    lineHeight: 18,
    color: t.text.secondary,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' }),
  },
  hint: { fontSize: 14, color: t.text.secondary },
});
