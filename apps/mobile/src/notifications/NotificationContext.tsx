import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { setPendingRoute, takePendingRoute } from './pendingLink';
import { loadNotifications } from './expoNotifications';
import { router } from 'expo-router';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { NotificationService, safeRoute } from './NotificationService';

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: string;
  group?: string;
  reference?: string;
  data?: any;
  isRead: boolean;
  readAt?: string;
  createdAt: string;
}

interface NotificationContextType {
  notifications: AppNotification[];
  unreadCount: number;
  isCenterVisible: boolean;
  openNotificationCenter: () => void;
  closeNotificationCenter: () => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  triggerPushAlert: (title: string, body: string, data?: any) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType>({
  notifications: [],
  unreadCount: 0,
  isCenterVisible: false,
  openNotificationCenter: () => {},
  closeNotificationCenter: () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
  refreshNotifications: async () => {},
  triggerPushAlert: async () => {}
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, activeRole } = useAuth();
  // Staff see every notice in the bell, messages included; everyone else counts messages on the Chats tab instead.
  const isStaff = activeRole === 'admin';
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [isCenterVisible, setIsCenterVisible] = useState(false);
  const knownNotificationIds = useRef<Set<string>>(new Set());
  const initialLoadDone = useRef(false);

  // Register push notifications when authenticated
  useEffect(() => {
    if (token) {
      NotificationService.registerForPushNotifications().catch(() => {});
    }
  }, [token]);

  // Tapping a push notification opens the screen it names (cold start included). Signed out: remember it, open it after sign-in.
  useEffect(() => {
    const open = (response: import('expo-notifications').NotificationResponse | null | undefined) => {
      const route = safeRoute(response?.notification?.request?.content?.data);
      if (!route) return;
      if (!token) {
        setPendingRoute(route);
        return;
      }
      try {
        router.push(route as any);
      } catch {
        /* navigation not ready: the notification stays in the in-app list */
      }
    };
    const Notifications = loadNotifications();
    if (!Notifications) return;
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => sub.remove();
  }, [token]);

  // After signing in, open the screen the person originally tapped (a moment later, so the sign-in navigation finishes first).
  useEffect(() => {
    if (!token) return;
    const route = takePendingRoute();
    if (!route) return;
    const t = setTimeout(() => {
      try {
        router.push(route as any);
      } catch {
        /* ignore */
      }
    }, 700);
    return () => clearTimeout(t);
  }, [token]);

  // Load and live poll notifications
  const refreshNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.getNotifications(30);
      const all: AppNotification[] = res.notifications || [];
      // Chat messages are counted on the Chats tab, so the bell lists and counts everything else.
      const items = isStaff ? all : all.filter((n) => n.category !== 'chat');
      const chatUnread = isStaff ? 0 : all.filter((n) => n.category === 'chat' && !n.isRead).length;
      const allUnread = res.unreadCount || 0;
      const unread = Math.max(0, allUnread - chatUnread);

      // Check for newly arrived notifications to trigger local push notification banner
      // (Skipped when this phone already receives real remote push, otherwise each alert would show twice.)
      if (initialLoadDone.current && !NotificationService.hasRemotePush) {
        for (const item of all) {
          if (!knownNotificationIds.current.has(item.id) && !item.isRead) {
            NotificationService.triggerLocalPushNotification(
              item.title,
              item.body,
              { reference: item.reference, ...item.data }
            ).catch(() => {});
          }
        }
      }

      // Update known IDs
      all.forEach((it) => knownNotificationIds.current.add(it.id));
      initialLoadDone.current = true;

      setNotifications(items);
      setUnreadCount(unread);
      NotificationService.setBadge(allUnread).catch(() => undefined);
    } catch {
      // Silently handle background polling failures
    }
  }, [token, isStaff]);

  useEffect(() => {
    if (!token) {
      setNotifications([]);
      setUnreadCount(0);
      knownNotificationIds.current.clear();
      initialLoadDone.current = false;
      return;
    }

    refreshNotifications();

    // Live background polling interval (every 6 seconds)
    const interval = setInterval(() => {
      refreshNotifications();
    }, 6000);

    return () => clearInterval(interval);
  }, [token, refreshNotifications]);

  const markAsRead = async (id: string) => {
    try {
      await api.markNotificationAsRead(id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      console.warn('Failed to mark notification as read:', err);
    }
  };

  const markAllAsRead = async () => {
    try {
      await api.markAllNotificationsAsRead();
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
      );
      setUnreadCount(0);
    } catch (err) {
      console.warn('Failed to mark all notifications as read:', err);
    }
  };

  const triggerPushAlert = async (title: string, body: string, data?: any) => {
    await NotificationService.triggerLocalPushNotification(title, body, data);
    refreshNotifications();
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isCenterVisible,
        openNotificationCenter: () => setIsCenterVisible(true),
        closeNotificationCenter: () => setIsCenterVisible(false),
        markAsRead,
        markAllAsRead,
        refreshNotifications,
        triggerPushAlert
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);
