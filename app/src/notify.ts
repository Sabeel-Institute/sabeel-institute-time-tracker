// Native push registration, Android and iOS (web sibling: notify.web.ts). Grabs
// the device's own push token and files it under the user's pushTokens so Cloud
// Functions can reach this device: FCM's token on Android, Apple's on an iPhone
// (the server sends those to Apple directly, functions/src/apns.ts). Never
// throws — notifications are best-effort and must not disturb sign-in.
import { useEffect } from 'react';
import { Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ApplicationReleaseType,
  getIosApplicationReleaseTypeAsync,
  getIosPushNotificationServiceEnvironmentAsync,
} from 'expo-application';
import * as Notifications from 'expo-notifications';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import {
  COLLECTIONS,
  PUSH_CHANNEL_ID,
  PUSH_CHANNEL_NAME,
  decodeNotifRoute,
  type ApnsEnvironment,
  type PushTokenDoc,
} from '@sabeel/shared';
import { auth, db } from './firebase';
import { USE_EMULATORS } from './env';
import { openNotifRoute } from './notifRouting';
import { captureError } from './sentry';

// Foreground notifications still show as banners (default is silent-drop).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * Route notification taps. Two sources, because a tap can arrive in two very
 * different states: the listener covers a running app (foreground or resumed
 * from the background), while getLastNotificationResponseAsync covers the tap
 * that launched a killed app — that one happened before any JS existed, so it
 * can only be collected after the fact. Both can report the SAME tap on a cold
 * start, hence the identifier dedup.
 */
export function useNotifTaps(): void {
  useEffect(() => {
    let live = true;
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (live && r) handleResponse(r);
    });
    const sub = Notifications.addNotificationResponseReceivedListener(handleResponse);
    // FCM/APNs can rotate the device token while the app runs; keep the row
    // pointed at the current token instead of leaving the old one behind.
    const tokenSub = Notifications.addPushTokenListener((token) => {
      if (typeof token.data !== 'string' || !token.data) return;
      void handleDeviceToken(token.data).catch((e) => captureError(e, { source: 'pushTokenListener' }));
    });
    return () => {
      live = false;
      sub.remove();
      tokenSub.remove();
    };
  }, []);
}

let lastHandledId: string | null = null;

function handleResponse(response: Notifications.NotificationResponse): void {
  const id = response.notification.request.identifier;
  if (id === lastHandledId) return;
  lastHandledId = id;
  const route = decodeNotifRoute(response.notification.request.content.data);
  // No route (or an unreadable one) just means the app opens where it was.
  if (route) openNotifRoute(route);
}

/**
 * Native can deep-link to its own settings page, so a blocked device gets a
 * button rather than instructions. The web sibling cannot — see there.
 */
export const canOpenPushSettings = true;

export function openPushSettings(): void {
  // openSettings REJECTS when the platform cannot honour it, and a bare `void`
  // would leave that unhandled. There is nothing useful to do about it: the
  // screen has already said where the setting lives.
  void Linking.openSettings().catch(() => undefined);
}

/** Mirrors the web sibling — see notify.web.ts for why this is not a boolean. */
export type PushEnableResult = 'granted' | 'denied' | 'unavailable';

/**
 * What the notification settings screen should offer. Mirrors the web sibling;
 * `canAskAgain` is Android's way of saying the prompt has been spent, which is
 * the same dead end as a browser 'denied'.
 */
export async function pushPromptState(): Promise<
  'granted' | 'denied' | 'default' | 'unsupported'
> {
  // Deliberately says nothing about USE_EMULATORS — the web sibling explains
  // why. What the DEVICE will permit does not depend on which Firebase backend
  // it is pointed at, and reporting 'unsupported' locally hid the whole control
  // from every emulator-backed run. Registration is what the emulator gates.
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (perm.granted) return 'granted';
    return perm.canAskAgain ? 'default' : 'denied';
  } catch {
    return 'unsupported';
  }
}

/**
 * Ask for permission and register: the Home card's and the settings screen's
 * "turn these on", always from a press.
 *
 * The ONLY place the system prompt is raised. On iOS it can be shown once per
 * install, and a "Don't Allow" given before the person knows what the app
 * sends can be undone only in Settings; so sign-in registers a device that has
 * already allowed notifications and asks nothing (`registerPush`, called from
 * App.tsx), and the asking happens here, where somebody has just tapped
 * "Enable notifications". Android follows the same rule.
 */
export async function enablePush(uid: string): Promise<PushEnableResult> {
  // The RETURN, not just the permission afterwards. Permission granted with no
  // token filed — a device that refused the token — is not a success, and
  // reporting it as one puts "enabled" over a device that will receive
  // nothing. Same three outcomes as the web sibling.
  if (await registerPush(uid, true)) return 'granted';
  const state = await pushPromptState();
  if (state === 'granted' || state === 'unsupported') return 'unavailable';
  // 'default' here means the system dialog was dismissed rather than refused —
  // still askable, so the screen re-reads the state and keeps offering.
  return 'denied';
}

/**
 * Channels this app used to post to and never will again. Deleted on every
 * registration, because each one lingers in Android's notification settings as a
 * switch that does nothing — which is the whole defect PUSH_CHANNEL_ID exists to
 * end, and leaving these behind reproduces it three times over.
 *
 * `default` is ours: the app created it and no send ever named it. The other two
 * belong to the transports, and Android labels BOTH of them "Miscellaneous" —
 * which is why a device that ran the old build shows two identical entries by
 * that name. They were created because a send that names no channel is not
 * rejected: whichever side displays it invents a home for it.
 *
 *   fcm_fallback_notification_channel              firebase-messaging, backgrounded
 *   expo_notifications_fallback_notification_channel   expo-notifications, foreground
 *
 * Deleting them sticks only because nothing can recreate them now. Both sides
 * read the SAME field: FCM's SDK uses `android.notification.channel_id`, and
 * expo's FirebaseNotificationTrigger.getNotificationChannel() returns
 * `remoteMessage.notification?.channelId`. The server sets it on every send and
 * the manifest names PUSH_CHANNEL_ID as the default, so neither transport has a
 * reason to fall back. Remove either of those and these come straight back.
 */
const RETIRED_CHANNEL_IDS = [
  'default',
  'fcm_fallback_notification_channel',
  'expo_notifications_fallback_notification_channel',
];

/**
 * The row this device registers under its token (PushTokenDoc).
 *
 * An iPhone's row also says WHICH of Apple's two push services issued the
 * token, because each refuses the other's and the server must ask the right
 * one. The build's provisioning profile says which: development (an Xcode
 * build on a phone) or production. Only two installs carry no profile, and they
 * are the two ends: the SIMULATOR, whose tokens come from Apple's sandbox, and
 * an install from TestFlight or the App Store, which always uses production.
 */
async function deviceRow(token: string): Promise<PushTokenDoc> {
  const updatedAt = Date.now();
  if (Platform.OS !== 'ios') return { token, platform: 'android', updatedAt };
  return { token, platform: 'ios', apnsEnvironment: await apnsEnvironment(), updatedAt };
}

async function apnsEnvironment(): Promise<ApnsEnvironment> {
  const fromProfile = await getIosPushNotificationServiceEnvironmentAsync();
  if (fromProfile === 'development' || fromProfile === 'production') return fromProfile;
  const release = await getIosApplicationReleaseTypeAsync();
  return release === ApplicationReleaseType.SIMULATOR ? 'development' : 'production';
}

/**
 * The row this device last registered under its token, persisted so sign-out
 * can remove the right row even after permission is revoked, the token rotates,
 * or the app restarts.
 */
const PUSH_REGISTRATION_KEY = 'sabeel.pushRegistration';
interface PushRegistration {
  uid: string;
  token: string;
}
let activeRegistration: PushRegistration | null = null;

function parseRegistration(raw: string | null): PushRegistration | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PushRegistration> | null;
    return typeof value?.uid === 'string' && typeof value?.token === 'string'
      ? { uid: value.uid, token: value.token }
      : null;
  } catch {
    return null;
  }
}

async function readStoredRegistration(): Promise<PushRegistration | null> {
  try {
    return parseRegistration(await AsyncStorage.getItem(PUSH_REGISTRATION_KEY));
  } catch {
    return null;
  }
}

async function storeRegistration(registration: PushRegistration | null): Promise<void> {
  activeRegistration = registration;
  try {
    if (registration) await AsyncStorage.setItem(PUSH_REGISTRATION_KEY, JSON.stringify(registration));
    else await AsyncStorage.removeItem(PUSH_REGISTRATION_KEY);
  } catch {
    // Storage unavailable; the in-memory copy still covers this run.
  }
}

/**
 * A Firestore write resolves only after the server acknowledges it. Offline,
 * that can be forever; registration is best-effort and the UI must not hang.
 */
const ROW_WRITE_GRACE_MS = 4000;

async function fileTokenRow(uid: string, token: string, previousToken?: string): Promise<void> {
  if (previousToken && previousToken !== token) {
    void deleteDoc(doc(db, COLLECTIONS.users, uid, 'pushTokens', previousToken))
      .catch((e) => captureError(e, { source: 'pushTokenCleanup' }));
  }
  const write = setDoc(doc(db, COLLECTIONS.users, uid, 'pushTokens', token), await deviceRow(token));
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      write,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, ROW_WRITE_GRACE_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
  write.catch((e) => captureError(e, { source: 'registerPush' }));
  await storeRegistration({ uid, token });
}

async function handleDeviceToken(token: string): Promise<void> {
  if (USE_EMULATORS && Platform.OS !== 'ios') return;
  const current = activeRegistration ?? (await readStoredRegistration());
  if (!current || current.token === token) return;
  if (auth.currentUser?.uid !== current.uid) return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await fileTokenRow(current.uid, token, current.token);
}

/**
 * Register this device for push. Asks for permission only when `prompt` is true,
 * which only `enablePush` (a press) passes; at sign-in a device that has not
 * allowed notifications yet is simply not registered.
 */
export async function registerPush(uid: string, prompt = false): Promise<boolean> {
  try {
    // BEFORE the token, or the first message can race the channel into
    // existence. The server addresses this same id — see PUSH_CHANNEL_ID for why
    // both sides must name it and why the importance has to be right first time.
    await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
      name: PUSH_CHANNEL_NAME,
      importance: Notifications.AndroidImportance.HIGH,
    });
    for (const dead of RETIRED_CHANNEL_IDS) {
      // Failure is fine: on a fresh install there is nothing to delete.
      await Notifications.deleteNotificationChannelAsync(dead).catch(() => undefined);
    }
    const perm = prompt
      ? await Notifications.requestPermissionsAsync()
      : await Notifications.getPermissionsAsync();
    if (!perm.granted) return false;
    // FCM has no emulator, so an Android token minted here could never be
    // delivered to and would make local runs non-deterministic. An iPhone's is
    // different: the simulator's token is real and Apple's sandbox delivers to
    // it (`npx sabeel-ci send-test-push --apple`), so an emulator build registers it
    // and the rules see the row; the emulated functions themselves send nothing
    // (functions/src/messaging.ts). BELOW the channel setup and the prompt, and
    // that placement is the point: with this on the first line an
    // emulator-backed build — the only kind that reaches the AVD outside a
    // release — could never create the channel or raise the dialog even once.
    if (USE_EMULATORS && Platform.OS !== 'ios') return false;
    const { data: token } = await Notifications.getDevicePushTokenAsync();
    if (typeof token !== 'string' || !token) return false;
    const previous = activeRegistration ?? (await readStoredRegistration());
    const previousToken = previous?.uid === uid ? previous.token : undefined;
    await fileTokenRow(uid, token, previousToken);
    return true;
  } catch (e) {
    captureError(e, { source: 'registerPush' });
    return false;
  }
}

/**
 * Called on sign-out: pushes target the DEVICE, not the session, so without
 * this a shared phone keeps getting the previous account's notifications.
 */
export async function unregisterPush(uid: string): Promise<void> {
  if (USE_EMULATORS && Platform.OS !== 'ios') return;
  const cached = activeRegistration;
  const stored = cached?.uid === uid ? cached : await readStoredRegistration();
  let currentToken: string | undefined;
  try {
    const { data } = await Notifications.getDevicePushTokenAsync();
    if (typeof data === 'string' && data) currentToken = data;
  } catch {
    // Permission never granted / no token — nothing more to ask the device.
  }
  const tokens = new Set<string>();
  if (stored?.uid === uid) tokens.add(stored.token);
  if (currentToken) tokens.add(currentToken);
  let allDeleted = true;
  for (const token of tokens) {
    try {
      await deleteDoc(doc(db, COLLECTIONS.users, uid, 'pushTokens', token));
    } catch (e) {
      allDeleted = false;
      captureError(e, { source: 'unregisterPush' });
    }
  }
  activeRegistration = null;
  // Keep the stored registration for a retry if a delete did not land.
  if (allDeleted) await storeRegistration(null);
}
