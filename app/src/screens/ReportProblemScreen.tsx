import { useRef, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { REPORT_MAX_LENGTH, REPORT_TOO_LONG, reportTextReady } from '@sabeel/shared';
import {
  explainReportError,
  KEPT_NOT_EMAILED,
  keepReportDraft,
  newReportRequestId,
  readReportDraft,
  sendProblemReport,
  SENT_MESSAGE,
  STILL_SENDING,
} from '../problemReport';
import { Button, ErrorText, Field, Notice, Screen } from '../components/ui';
import { getTheme } from '../theme';

const t = getTheme();

const LABEL = 'What or who are you reporting, and what is wrong?';

/**
 * Report a problem: one field and Send (ci-tools' docs/stores/decisions.md,
 * decision 4). The person names the entry, note or person and says what is
 * wrong, in their own words; the server keeps it and emails it to the
 * institute's administrators, who reply by email. No categories, no picker,
 * no history: the administrators act through the app's ordinary screens.
 *
 * What is typed survives Back: the draft is kept for this account until it is
 * sent (problemReport.ts).
 */
export function ReportProblemScreen({ uid }: { uid: string }) {
  const [initial] = useState(() => readReportDraft(uid));
  const [text, setText] = useState(initial.text);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Button's busy flag is state, a render late; a same-frame second tap would
  // otherwise send the report twice.
  const sending = useRef(false);
  const currentText = useRef(text);
  const attempt = useRef<{ text: string; id: string } | null>(
    initial.requestId ? { text: initial.text, id: initial.requestId } : null,
  );

  const edit = (value: string) => {
    currentText.current = value;
    setText(value);
    if (attempt.current && attempt.current.text !== value) attempt.current = null;
    keepReportDraft(uid, value, attempt.current?.id);
    setNotice(null);
  };

  const send = async () => {
    if (sending.current) return;
    sending.current = true;
    const sent = currentText.current;
    setError(null);
    setNotice(null);
    const requestId = attempt.current?.text === sent ? attempt.current.id : newReportRequestId();
    attempt.current = { text: sent, id: requestId };
    // Keep the id with the draft across Back/remount so a retry after a lost
    // response or pending result uses the same idempotency key.
    keepReportDraft(uid, sent, requestId);
    try {
      const mail = await sendProblemReport(sent, requestId);
      if (mail === 'pending') {
        setNotice(STILL_SENDING);
        return;
      }
      attempt.current = null;
      if (currentText.current === sent) {
        currentText.current = '';
        setText('');
        keepReportDraft(uid, '');
      }
      setNotice(mail === 'failed' ? KEPT_NOT_EMAILED : SENT_MESSAGE);
    } catch (e) {
      setError(explainReportError(e));
    } finally {
      sending.current = false;
    }
  };

  const tooLong = text.trim().length > REPORT_MAX_LENGTH;

  return (
    <Screen
      width="read"
      subtitle="Your report goes to the institute’s administrators with your name and email address, so they can reply."
    >
      <Field label={LABEL} value={text} onChangeText={edit} multiline />
      {tooLong ? <Text style={styles.warn}>{REPORT_TOO_LONG}</Text> : null}
      <Button label="Send" onPress={send} disabled={!reportTextReady(text)} />
      {notice ? <Notice tone={notice === KEPT_NOT_EMAILED ? 'info' : 'success'}>{notice}</Notice> : null}
      <ErrorText error={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  warn: { fontSize: 14, color: t.text.danger },
});
