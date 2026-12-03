import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { httpsCallable } from 'firebase/functions';
import {
  dayKeyFor,
  deviceTimeZone,
  type ReportFilter,
  type ReportPerson,
  type ReportWeeks,
  type ReportWeeksRequest,
} from '@sabeel/shared';
import { functions } from './firebase';
import type { UserRow } from './users';
import { useEligibleApprovers } from './waiting';

const exportCsvFn = httpsCallable<ReportFilter, { csv: string; filename: string }>(functions, 'exportCsv');
const reportWeeksFn = httpsCallable<ReportWeeksRequest, ReportWeeks>(functions, 'reportWeeks');

/** Every entry in the filter, one line each: the only file the server builds. It is named here, like the others. */
export async function fetchCsv(filter: ReportFilter): Promise<string> {
  return (await exportCsvFn(filter)).data.csv;
}

// The last answer for each request, shown at once when Reports asks again
// (back from a timesheet, the other tab) while the fresh one is fetched.
const lastAnswer = new Map<string, ReportWeeks>();

/**
 * The weeks of a run of days, fetched again each time the screen comes back
 * into view: an approval made on the timesheet just opened shows on return.
 * `data` is the last answer, kept while a newer one is on its way.
 */
export function useReportWeeks(request: ReportWeeksRequest | null): {
  data: ReportWeeks | undefined;
  error: string | null;
} {
  const key = request ? `${request.fromKey}|${request.toKey}|${request.uid ?? ''}` : null;
  const [answer, setAnswer] = useState<{ key: string; data: ReportWeeks } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Each return to the screen; its first showing is the mount's own fetch.
  const [visits, setVisits] = useState(0);
  const shown = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (shown.current) setVisits((n) => n + 1);
      shown.current = true;
    }, []),
  );

  useEffect(() => {
    if (!key) return;
    const [fromKey, toKey, uid] = key.split('|');
    let live = true;
    setError(null);
    reportWeeksFn({ fromKey, toKey, ...(uid ? { uid } : {}) })
      .then((res) => {
        lastAnswer.set(key, res.data);
        if (live) setAnswer({ key, data: res.data });
      })
      .catch((e: unknown) => {
        if (live) setError((e as Error).message);
      });
    return () => {
      live = false;
    };
  }, [key, visits]);

  const data = answer?.key === key ? answer.data : key ? lastAnswer.get(key) : undefined;
  return { data, error };
}

/** People as Reports lists them, from the live user list. */
export function useReportPeople(users: UserRow[] | undefined): ReportPerson[] | undefined {
  return useMemo(() => {
    if (!users) return undefined;
    const zone = deviceTimeZone();
    return users
      .filter((u) => u.status !== 'pending')
      .map((u) => ({
        uid: u.uid,
        name: u.displayName,
        email: u.email,
        joinedKey: typeof u.createdAt === 'number' ? dayKeyFor(u.createdAt, zone) : null,
        active: u.status === 'active',
        approverUid: u.approverUid,
        admin: u.admin,
      }));
  }, [users]);
}

/**
 * Everyone who may approve now, once the server has said so: what tells a
 * stuck week from a waiting one. undefined until then.
 */
export function useApproverUids(): ReadonlySet<string> | undefined {
  const byUid = useEligibleApprovers();
  return useMemo(() => (byUid ? new Set(byUid.keys()) : undefined), [byUid]);
}

/** The day an instant fell on, on this device: for 'with Bilal since Nov 29'. */
export function dayOfHere(epochMs: number): string {
  return dayKeyFor(epochMs, deviceTimeZone());
}
