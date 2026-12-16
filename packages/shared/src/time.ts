// All timezone math goes through these helpers, on every surface, so buckets
// always agree. Entries are bucketed in the timezone where the work happened
// (entry.timeZone), never the viewer's. Built on Intl — no date library.

/** IANA timezone of the current device. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// Constructing an Intl.DateTimeFormat is far costlier than formatting with
// one, above all on Hermes (no JIT; ICU behind JNI), and a timesheet review
// formats hundreds of instants. One formatter per zone; a zone Intl rejects
// throws RangeError on every call, as before, and is never cached.
const dayKeyFormats = new Map<string, Intl.DateTimeFormat>();
const timeOfDayFormats = new Map<string, Intl.DateTimeFormat>();

function cachedFormat(cache: Map<string, Intl.DateTimeFormat>, timeZone: string, make: () => Intl.DateTimeFormat) {
  let format = cache.get(timeZone);
  if (!format) {
    format = make();
    cache.set(timeZone, format);
  }
  return format;
}

/** 'YYYY-MM-DD' of an instant in a given IANA timezone. */
export function dayKeyFor(epochMs: number, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return cachedFormat(dayKeyFormats, timeZone, () => new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })).format(new Date(epochMs));
}

/** 'HH:MM' (24h) of an instant in a given IANA timezone. */
export function timeOfDayFor(epochMs: number, timeZone: string): string {
  const parts = cachedFormat(timeOfDayFormats, timeZone, () => new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })).formatToParts(new Date(epochMs));
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  // Some ICU builds format midnight as 24:xx under hour12:false.
  return `${hour === '24' ? '00' : hour}:${minute}`;
}

/** Use UTC for display when an older stored timezone is unavailable. */
export function entryDisplayTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return timeZone;
  } catch (e) {
    if (e instanceof RangeError) return 'UTC';
    throw e;
  }
}

/** Short timezone label (e.g. 'PDT', 'GMT+8') for display next to times. */
export function tzLabelFor(epochMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'short',
  }).formatToParts(new Date(epochMs));
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? timeZone;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** dayKey → {y, m, d} numbers. */
export function parseDayKey(dayKey: string): { y: number; m: number; d: number } {
  const [y, m, d] = dayKey.split('-').map(Number);
  return { y, m, d };
}

/**
 * A real calendar day written YYYY-MM-DD, the only shape the helpers here
 * accept: anything else turns into NaN keys, and periodsOfMonth never ends on
 * them. A key from outside — a link, a notification — is checked with this
 * before it reaches them.
 */
export function isDayKey(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s;
}

/** The dayKey n days after the given one (calendar arithmetic, tz-independent). */
export function addDays(dayKey: string, n: number): string {
  const { y, m, d } = parseDayKey(dayKey);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 0 = Monday … 6 = Sunday for a dayKey. */
export function weekdayIndex(dayKey: string): number {
  const { y, m, d } = parseDayKey(dayKey);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/**
 * The Monday-start week containing a dayKey, as an inclusive dayKey range.
 * Weeks are calendar constructs on local dates, so this needs no timezone.
 */
export function weekRange(dayKey: string): { fromKey: string; toKey: string } {
  const fromKey = addDays(dayKey, -weekdayIndex(dayKey));
  return { fromKey, toKey: addDays(fromKey, 6) };
}

/** The month containing a dayKey, as an inclusive dayKey range. */
export function monthRange(dayKey: string): { fromKey: string; toKey: string } {
  const { y, m } = parseDayKey(dayKey);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { fromKey: `${y}-${pad(m)}-01`, toKey: `${y}-${pad(m)}-${pad(lastDay)}` };
}

// Timesheet periods: calendar weeks Sunday–Saturday, CLIPPED to month boundaries,
// so the first/last period of a month may be partial and a period never crosses
// months. A period is identified by its start dayKey (the "periodKey"). Like weeks,
// periods are calendar constructs on local dates — no timezone involved; an entry
// belongs to the period containing its (work-local) dayKey.
// firestore.rules recomputes the same key independently (periodKeyOf) so a client
// cannot stamp a false periodKey to dodge a submitted/approved lock — any change
// here MUST be mirrored there.

/** 0 = Sunday … 6 = Saturday for a dayKey. */
export function sundayIndex(dayKey: string): number {
  const { y, m, d } = parseDayKey(dayKey);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The periodKey (start dayKey) of the clipped Sun–Sat period containing dayKey. */
export function periodKeyFor(dayKey: string): string {
  const sunday = addDays(dayKey, -sundayIndex(dayKey));
  const { fromKey } = monthRange(dayKey);
  return sunday < fromKey ? fromKey : sunday;
}

/** The clipped period containing dayKey, as an inclusive dayKey range. */
export function periodRangeFor(dayKey: string): { fromKey: string; toKey: string } {
  const fromKey = periodKeyFor(dayKey);
  const saturday = addDays(addDays(dayKey, -sundayIndex(dayKey)), 6);
  const { toKey: monthEnd } = monthRange(dayKey);
  return { fromKey, toKey: saturday > monthEnd ? monthEnd : saturday };
}

/** All periods of dayKey's month, in order (4–6; first/last may be partial). */
export function periodsOfMonth(dayKey: string): { fromKey: string; toKey: string }[] {
  const { toKey: monthEnd } = monthRange(dayKey);
  const periods: { fromKey: string; toKey: string }[] = [];
  let cursor = monthRange(dayKey).fromKey;
  while (cursor <= monthEnd) {
    const p = periodRangeFor(cursor);
    periods.push(p);
    cursor = addDays(p.toKey, 1);
  }
  return periods;
}

/** True once the period has begun — future periods cannot be submitted. */
export function periodHasStarted(periodKey: string, todayKey: string): boolean {
  return periodKey <= todayKey;
}

// Labels name a calendar day, so they format in UTC with fixed options: one
// formatter each, built on first use (see dayKeyFormats for why).
let monthFormat: Intl.DateTimeFormat | undefined;
let shortDayFormat: Intl.DateTimeFormat | undefined;
let longDayFormat: Intl.DateTimeFormat | undefined;
let longDayYearFormat: Intl.DateTimeFormat | undefined;
const utcDay = (dayKey: string, day = true) => {
  const { y, m, d } = parseDayKey(dayKey);
  return new Date(Date.UTC(y, m - 1, day ? d : 1));
};

/** 'July 2026': the month a day falls in. */
export function monthLabel(dayKey: string): string {
  monthFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  return monthFormat.format(utcDay(dayKey, false));
}

/** Human label for a period: 'Jul 5 – Jul 11' (or 'Dec 28 – Jan 3' across years). */
export function periodLabel(range: { fromKey: string; toKey: string }): string {
  shortDayFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  return `${shortDayFormat.format(utcDay(range.fromKey))} – ${shortDayFormat.format(utcDay(range.toKey))}`;
}

/** A day in a sentence: 'Nov 1'. */
export function shortDayLabel(dayKey: string): string {
  shortDayFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
  return shortDayFormat.format(utcDay(dayKey));
}

/** Human label for a day: 'Sunday, Nov 1'. The year only when it is not `currentYear`'s. */
export function dayLabel(dayKey: string, currentYear?: number): string {
  const withYear = currentYear !== undefined && currentYear !== parseDayKey(dayKey).y;
  const format = withYear
    ? (longDayYearFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }))
    : (longDayFormat ??= new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric' }));
  return format.format(utcDay(dayKey));
}

function wallMsAt(epochMs: number, timeZone: string): number {
  const { y, m, d } = parseDayKey(dayKeyFor(epochMs, timeZone));
  const [h, min] = timeOfDayFor(epochMs, timeZone).split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
}

/**
 * The instant corresponding to a wall-clock time in a given IANA timezone.
 * Inverse of dayKeyFor/timeOfDayFor. A repeated fall-back time resolves to the
 * first occurrence unless `preferEpoch` names an offset side (same UTC offset)
 * to keep; a nonexistent spring-forward gap time shifts forward by the gap.
 */
export function epochFor(dayKey: string, hhmm: string, timeZone: string, preferEpoch?: number): number {
  const { y, m, d } = parseDayKey(dayKey);
  const [h, min] = hhmm.split(':').map(Number);
  const wantWall = Date.UTC(y, m - 1, d, h, min);
  // Offsets a day either side capture both sides of a DST transition.
  const offsets = new Set<number>();
  for (const hours of [-24, -12, 0, 12, 24]) {
    const probe = wantWall + hours * 60 * 60 * 1000;
    offsets.add(wallMsAt(probe, timeZone) - probe);
  }
  const candidates = [...offsets].map((offset) => wantWall - offset);
  const exact = candidates.filter((t) => wallMsAt(t, timeZone) === wantWall);
  if (exact.length > 0) {
    if (preferEpoch !== undefined) {
      // wallMsAt has minute resolution; normalize so seconds/milliseconds in a
      // real clock-out timestamp don't skew the preferred offset.
      const base = Math.floor(preferEpoch / 60000) * 60000;
      const preferred = wallMsAt(base, timeZone) - base;
      const matching = exact.find((t) => wallMsAt(t, timeZone) - t === preferred);
      if (matching !== undefined) return matching;
    }
    return Math.min(...exact);
  }
  // Nonexistent wall time: choose the later candidate, i.e. the shifted-forward
  // clock time (02:30 in a spring gap becomes 03:30, not 01:30).
  return Math.max(...candidates);
}

/** Whole minutes between two instants, rounded to the nearest minute. */
export function minutesBetween(startMs: number, endMs: number): number {
  return Math.round((endMs - startMs) / 60000);
}

/** The minutes an entry counts: its length to the nearest minute, and at least one. */
export function entryMinutes(startMs: number, endMs: number): number {
  return Math.max(1, minutesBetween(startMs, endMs));
}

/** 125 → '2h 05m'; 45 → '45m'. */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${pad(m)}m`;
}
