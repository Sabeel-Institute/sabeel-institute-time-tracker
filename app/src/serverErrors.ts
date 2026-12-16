/**
 * Turn a callable failure into something a person can read. The Functions SDK
 * reports an unreachable backend as "internal", and since firebase 13 appends
 * the HTTP status ("... [403]") to HttpsError messages; neither belongs on
 * screen. Expected server refusals keep their own words, without the suffix.
 */
export const SERVER_UNREACHABLE = 'Could not reach the server. Check your connection and try again.';

export function callableErrorMessage(e: unknown, unreachable = SERVER_UNREACHABLE): string {
  const code = (e as { code?: unknown } | null)?.code;
  if (
    code === 'functions/internal'
    || code === 'functions/unavailable'
    || code === 'functions/deadline-exceeded'
    || code === 'functions/cancelled'
  ) {
    return unreachable;
  }
  const message = e instanceof Error ? e.message : String(e);
  return typeof code === 'string' && code.startsWith('functions/')
    ? message.replace(/\s*\[\d+\]\s*$/, '')
    : message;
}
