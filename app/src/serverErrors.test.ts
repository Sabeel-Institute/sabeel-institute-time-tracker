import { describe, expect, it } from 'vitest';
import { callableErrorMessage, SERVER_UNREACHABLE } from './serverErrors';

describe('callableErrorMessage', () => {
  it('translates an unreachable backend instead of showing "internal"', () => {
    for (const code of ['functions/internal', 'functions/unavailable', 'functions/deadline-exceeded', 'functions/cancelled']) {
      expect(callableErrorMessage(Object.assign(new Error('internal'), { code }))).toBe(SERVER_UNREACHABLE);
    }
  });

  it('keeps a server refusal in its own words but strips the HTTP status suffix', () => {
    expect(
      callableErrorMessage(Object.assign(new Error('Only managers can do that. [403]'), { code: 'functions/permission-denied' })),
    ).toBe('Only managers can do that.');
  });

  it('leaves local errors alone', () => {
    expect(callableErrorMessage(new Error('network down [500]'))).toBe('network down [500]');
  });
});
