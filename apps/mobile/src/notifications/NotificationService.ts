import { loadNotifications } from './expoNotifications';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { api } from '../api/client';

let handlerSet = false;
/** Show a banner, play the sound and update the badge when a notification arrives while the app is open. */
function ensureHandler() {
  const Notifications = loadNotifications();
  if (!Notifications || handlerSet) return Notifications;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true
    })
  });
  handlerSet = true;
  return Notifications;
}

const TOKEN_KEY = 'cc_push_token';

/** Screens a notification may open. Anything else is ignored, so a notification can never navigate to an arbitrary route. */
const ROUTE_PATTERN = /^(\/\((admin|customer|chauffeur|external-chauffeur|partner-company)\)(\/[A-Za-z0-9_\-]+)*|\/chat\/[A-Za-z0-9_\-]+)$/;

export function safeRoute(data: unknown): string | null {
  const route = (data as { route?: unknown } | null | undefined)?.route;
  return typeof route === 'string' && ROUTE_PATTERN.test(route) ? route : null;
}

function projectId(): string | undefined {
  return (
    (Constants.expoConfig?.extra as any)?.eas?.projectId ||
    (Constants as any).easConfig?.projectId ||
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    undefined
  );
}

export type PushStatus =
  | { state: 'registered'; token: string }
  | { state: 'denied' }
  | { state: 'unsupported'; reason: string };

/**
 * Remote (text) push notifications through Expo. A phone is registered only with a REAL Expo push token.
 * Without one (web, simulator, no EAS project id, permission refused) nothing is registered and the app
 * keeps working: new items still appear in the in-app notification list.
 */
export class NotificationService {
  private static started = false;
  private static remote = false;

  /** True when this phone is registered for real remote push (so the app should not also raise local banners). */
  static get hasRemotePush(): boolean {
    return this.remote;
  }

  static async registerForPushNotifications(): Promise<PushStatus> {
    if (Platform.OS === 'web') return { state: 'unsupported', reason: 'Push notifications are not available in the web preview.' };

    const Notifications = ensureHandler();
    if (!Notifications) return { state: 'unsupported', reason: 'Push notifications need a development build (they are not available in Expo Go).' };

    try {
      const existing = await Notifications.getPermissionsAsync();
      let status = existing.status;
      if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
      if (status !== 'granted') return { state: 'denied' };

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Comfort Chauffeurs alerts',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#D7B65D'
        });
      }

      const id = projectId();
      if (!id) {
        if (!this.started) console.warn('[push] No EAS project id configured (EXPO_PUBLIC_EAS_PROJECT_ID); remote push is off. See docs/mobile-push-setup.md.');
        this.started = true;
        return { state: 'unsupported', reason: 'This build has no push project id configured.' };
      }

      const token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
      if (!token) return { state: 'unsupported', reason: 'The device did not return a push token.' };

      await api.registerDevice({
        deviceToken: token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        deviceModel: `${Platform.OS} ${Constants.deviceName || 'device'}`.slice(0, 80)
      });
      await this.remember(token);
      this.remote = true;
      this.started = true;
      return { state: 'registered', token };
    } catch (err: any) {
      console.warn('[push] registration failed:', err?.message || err);
      return { state: 'unsupported', reason: 'Push registration failed on this device.' };
    }
  }

  /** Removes this phone from the account (called when signing out, so a shared phone stops receiving someone else's alerts). */
  static async unregister(): Promise<void> {
    try {
      const token = await this.recall();
      if (token) {
        await api.unregisterDevice(token).catch(() => undefined);
        await this.forget();
      }
    } finally {
      this.remote = false;
      this.started = false;
    }
  }

  static async setBadge(count: number) {
    try {
      await loadNotifications()?.setBadgeCountAsync(count);
    } catch {
      /* not supported everywhere */
    }
  }

  static async triggerLocalPushNotification(title: string, body: string, data?: Record<string, any>) {
    try {
      const Notifications = ensureHandler();
      if (!Notifications) return;
      await Notifications.scheduleNotificationAsync({ content: { title, body, data: data || {}, sound: true }, trigger: null });
    } catch (err) {
      console.warn('Could not trigger local notification:', err);
    }
  }

  private static async remember(token: string) {
    try {
      if (Platform.OS !== 'web') await SecureStore.setItemAsync(TOKEN_KEY, token);
    } catch {
      /* ignore */
    }
  }

  private static async recall(): Promise<string | null> {
    try {
      return Platform.OS === 'web' ? null : await SecureStore.getItemAsync(TOKEN_KEY);
    } catch {
      return null;
    }
  }

  private static async forget() {
    try {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  }
}
