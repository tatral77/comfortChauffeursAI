import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';

export type ExpoNotifications = typeof import('expo-notifications');

let cached: ExpoNotifications | null | undefined;

/**
 * Loads expo-notifications only when it can work. The package needs native code that Expo Go does not contain
 * (it throws "Cannot find native module" the moment it is imported, which used to break every screen). In Expo Go, on the
 * web, or if the native module is missing, this returns null and the app simply runs without banners or push: new items
 * still appear in the in-app notification list. A development build (or the store app) gets the full feature.
 */
export function loadNotifications(): ExpoNotifications | null {
  if (cached !== undefined) return cached;
  cached = null;
  if (Platform.OS === 'web') return cached;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return cached; // Expo Go
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require('expo-notifications') as ExpoNotifications;
  } catch (err: any) {
    console.warn('[notifications] unavailable on this build:', err?.message || err);
    cached = null;
  }
  return cached;
}
