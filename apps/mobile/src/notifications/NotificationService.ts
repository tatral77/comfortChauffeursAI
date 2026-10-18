import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '../api/client';

// Configure foreground notification behavior
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true
  })
});

export class NotificationService {
  private static isInitialized = false;

  static async registerForPushNotifications(): Promise<string | null> {
    if (this.isInitialized) return null;
    this.isInitialized = true;

    try {
      // In web, push notification permissions might not be supported directly by native
      if (Platform.OS === 'web') {
        const dummyToken = `web-token-${Date.now()}`;
        await api.registerDevice({
          deviceToken: dummyToken,
          platform: 'web',
          deviceModel: navigator.userAgent?.slice(0, 50) || 'Web Browser'
        });
        return dummyToken;
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        return null;
      }

      // Android requires specific notification channel
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Comfort Chauffeurs Alerts',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#D7B65D'
        });
      }

      // Get Expo Push Token
      let token = '';
      try {
        const tokenData = await Notifications.getExpoPushTokenAsync();
        token = tokenData.data;
      } catch {
        // Fallback for simulators without Play Services / APNs
        token = `device-token-${Platform.OS}-${Date.now()}`;
      }

      if (token) {
        const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
        await api.registerDevice({
          deviceToken: token,
          platform,
          deviceModel: `${Platform.OS.toUpperCase()} Device`
        });
      }

      return token;
    } catch (err) {
      console.warn('Failed to register device for push notifications:', err);
      return null;
    }
  }

  static async triggerLocalPushNotification(title: string, body: string, data?: Record<string, any>) {
    try {
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: data || {},
          sound: true
        },
        trigger: null // immediate
      });
    } catch (err) {
      console.warn('Could not trigger local notification:', err);
    }
  }
}
