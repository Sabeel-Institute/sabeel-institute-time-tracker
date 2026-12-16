import { describe, expect, it } from 'vitest';
import {
  rememberRedirectSignInError,
  subscribeRedirectSignInError,
  takeRedirectSignInError,
} from './redirectError';

describe('redirect sign-in errors', () => {
  it('hands a failure that settled before mount to the subscriber exactly once', () => {
    expect(takeRedirectSignInError()).toBeNull();
    const failure = Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' });
    rememberRedirectSignInError(failure);
    const seen: unknown[] = [];
    const stop = subscribeRedirectSignInError((e) => seen.push(e));
    stop();
    expect(seen).toEqual([failure]);
    expect(takeRedirectSignInError()).toBeNull();
  });

  it('delivers a failure that settles after the screen subscribed', () => {
    const seen: unknown[] = [];
    const stop = subscribeRedirectSignInError((e) => seen.push(e));
    const failure = new Error('late');
    rememberRedirectSignInError(failure);
    stop();
    expect(seen).toEqual([failure]);
  });
});
