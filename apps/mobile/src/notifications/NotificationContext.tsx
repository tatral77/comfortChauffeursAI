import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { NotificationService } from './NotificationService';

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: string;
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
  const { token } = useAuth();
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

  // Load and live poll notifications
  const refreshNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await api.getNotifications(30);
      const items: AppNotification[] = res.notifications || [];
      const unread = res.unreadCount || 0;

      // Check for newly arrived notifications to trigger local push notification banner
      if (initialLoadDone.current) {
        for (const item of items) {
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
      items.forEach((it) => knownNotificationIds.current.add(it.id));
      initialLoadDone.current = true;

      setNotifications(items);
      setUnreadCount(unread);
    } catch {
      // Silently handle background polling failures
    }
  }, [token]);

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
