import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { getFirestore } from 'firebase-admin/firestore';
import { reportError, sentryDsn } from './sentry';

/**
 * A device is registered to one account: the one that registered it last.
 *
 * Sign-out removes the registration itself, but waits for that only briefly
 * (`UNREGISTER_WAIT_MS`, app/src/session.ts): a delete the server has not
 * acknowledged by then goes with the credential and is never sent. The row
 * left behind is a valid token, so nothing prunes it, and the next person to
 * use the phone gets the previous one's notifications.
 *
 * The newest row is kept, not the one this call is about: two registrations
 * close together are handled in either order, and both must keep the same one.
 * Newest by `updateTime`, which is Firestore's, not the client's `updatedAt`.
 */
export async function keepNewestRegistration(token: string): Promise<void> {
  const rows = await getFirestore().collectionGroup('pushTokens').where('token', '==', token).get();
  const newestFirst = rows.docs.sort(
    (a, b) => b.updateTime.toMillis() - a.updateTime.toMillis() || a.ref.path.localeCompare(b.ref.path),
  );
  await Promise.all(newestFirst.slice(1).map((row) => row.ref.delete()));
}

/**
 * On every write, not only a create: the app writes its row again at each
 * launch, so a leftover that one failed call missed is cleared by the next.
 */
export const onPushTokenWritten = onDocumentWritten(
  { document: 'users/{uid}/pushTokens/{token}', secrets: [sentryDsn], retry: true },
  async (event) => {
    if (!event.data?.after.exists) return;
    try {
      await keepNewestRegistration(event.params.token);
    } catch (e) {
      await reportError(e);
      throw e;
    }
  },
);
