import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('firebase/functions', () => ({ httpsCallable: () => vi.fn() }));
vi.mock('./firebase', () => ({ functions: {} }));
vi.mock('./build-info', () => ({ BUILD_INFO: { version: '0.36.0' } }));

const { keepReportDraft, newReportRequestId, readReportDraft } = await import('./problemReport');

describe('Report a problem draft', () => {
  it('keeps the request id with the draft across a remount and clears it with the text', () => {
    expect(readReportDraft('u1')).toEqual({ text: '' });
    const requestId = newReportRequestId();
    expect(requestId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    keepReportDraft('u1', 'Something is wrong', requestId);
    expect(readReportDraft('u1')).toEqual({ text: 'Something is wrong', requestId });
    expect(readReportDraft('u2')).toEqual({ text: '' });
    keepReportDraft('u1', 'Something is wrong');
    expect(readReportDraft('u1')).toEqual({ text: 'Something is wrong' });
    keepReportDraft('u1', '');
    expect(readReportDraft('u1')).toEqual({ text: '' });
  });
});
