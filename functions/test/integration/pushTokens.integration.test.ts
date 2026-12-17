import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { EMULATOR_PROJECT_ID } from '@sabeel/shared';
import { keepNewestRegistration } from '../../src/pushTokens';

beforeAll(() => {
  if (getApps().length === 0) initializeApp({ projectId: EMULATOR_PROJECT_ID });
});

const rows = () => getFirestore().collectionGroup('pushTokens');
const register = (uid: string, token: string, updatedAt: number) =>
  getFirestore().doc(`users/${uid}/pushTokens/${token}`).set({ token, platform: 'android', updatedAt });
const registered = async () => (await rows().get()).docs.map((d) => d.ref.path).sort();

beforeEach(async () => {
  await Promise.all((await rows().get()).docs.map((d) => d.ref.delete()));
});

describe('keepNewestRegistration', () => {
  it("removes the last account's registration when the next one takes the phone", async () => {
    await register('alice', 'phone', 1);
    await register('alice', 'laptop', 1);
    await register('bob', 'phone', 2);
    await keepNewestRegistration('phone');
    expect(await registered()).toEqual(['users/alice/pushTokens/laptop', 'users/bob/pushTokens/phone']);
  });

  it("goes by the server's time, not the client's, so a wrong clock cannot keep a phone", async () => {
    await register('alice', 'phone', Number.MAX_SAFE_INTEGER);
    await register('bob', 'phone', 1);
    await keepNewestRegistration('phone');
    expect(await registered()).toEqual(['users/bob/pushTokens/phone']);
  });

  it('leaves the only registration alone, however often it is written', async () => {
    await register('alice', 'phone', 1);
    await register('alice', 'phone', 2);
    await keepNewestRegistration('phone');
    expect(await registered()).toEqual(['users/alice/pushTokens/phone']);
  });
});
