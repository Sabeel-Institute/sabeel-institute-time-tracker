// One-shot handoff from the web redirect sign-in result to the sign-in screen.
// getRedirectResult settles on the page load after the bounce back, before
// SignInScreen mounts; without this the error was only sent to Sentry and the
// person saw a blank sign-in screen.
let pending: unknown = null;
let hasPending = false;
const listeners = new Set<(e: unknown) => void>();

export function rememberRedirectSignInError(e: unknown): void {
  if (listeners.size > 0) {
    listeners.forEach((listener) => listener(e));
    return;
  }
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

/** Listen for errors, including a redirect error that settled before mount. */
export function subscribeRedirectSignInError(listener: (e: unknown) => void): () => void {
  listeners.add(listener);
  const e = takeRedirectSignInError();
  if (e !== null) listener(e);
  return () => {
    listeners.delete(listener);
  };
}
