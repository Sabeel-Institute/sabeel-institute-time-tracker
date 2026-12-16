import { expect, it } from 'vitest';
import { rememberRedirectSignInError, takeRedirectSignInError } from './redirectError';

it('hands a redirect sign-in failure to the next mount exactly once', () => {
  expect(takeRedirectSignInError()).toBeNull();
  const failure = Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' });
  rememberRedirectSignInError(failure);
  expect(takeRedirectSignInError()).toBe(failure);
  expect(takeRedirectSignInError()).toBeNull();
});
