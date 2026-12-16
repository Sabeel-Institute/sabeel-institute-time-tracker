// One-shot handoff from the web redirect sign-in result to the sign-in screen.
// getRedirectResult settles on the page load after the bounce back, before
// SignInScreen mounts; without this the error was only sent to Sentry and the
// person saw a blank sign-in screen.
let pending: unknown = null;
let hasPending = false;

export function rememberRedirectSignInError(e: unknown): void {
  pending = e;
  hasPending = true;
}

export function takeRedirectSignInError(): unknown | null {
  if (!hasPending) return null;
  const e = pending;
  pending = null;
  hasPending = false;
  return e;
}
