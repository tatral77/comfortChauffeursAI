import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface CreateNotificationDto {
  userId: string;
  title: string;
  body: string;
  category?: 'message' | 'booking_update' | 'quote' | 'dispatch' | 'alert' | string;
  reference?: string;
  data?: Record<string, any>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly db: DatabaseService) {}

  async getUserNotifications(userId: string, limit = 50) {
    const res = await this.db.query(
      `SELECT id, user_id, title, body, category, reference, data, is_read, read_at, created_at
       FROM user_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit]
    );

    const countRes = await this.db.query(
      `SELECT COUNT(*)::int AS unread_count
       FROM user_notifications
       WHERE user_id = $1 AND is_read = false`,
      [userId]
    );

    return {
      notifications: res.rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        title: r.title,
        body: r.body,
        category: r.category,
        reference: r.reference,
        data: r.data,
        isRead: r.is_read,
        readAt: r.read_at,
        createdAt: r.created_at
      })),
      unreadCount: countRes.rows[0]?.unread_count || 0
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    await this.db.query(
      `UPDATE user_notifications
       SET is_read = true, read_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [notificationId, userId]
    );
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    await this.db.query(
      `UPDATE user_notifications
       SET is_read = true, read_at = NOW(), updated_at = NOW()
       WHERE user_id = $1 AND is_read = false`,
      [userId]
    );
    return { success: true };
  }

  async createNotification(dto: CreateNotificationDto) {
    try {
      const res = await this.db.query(
        `INSERT INTO user_notifications (user_id, title, body, category, reference, data)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, title, body, category, reference, data, is_read, created_at`,
        [
          dto.userId,
          dto.title,
          dto.body,
          dto.category || 'message',
          dto.reference || null,
          JSON.stringify(dto.data || {})
        ]
      );

      const notification = res.rows[0];

      // Dispatch Push Notification to registered devices asynchronously
      this.dispatchPushNotification(dto).catch((err) => {
        this.logger.warn(`Push dispatch failed for user ${dto.userId}: ${err.message}`);
      });

      return notification;
    } catch (err: any) {
      this.logger.error(`Failed to create user notification: ${err.message}`);
      return null;
    }
  }

  private async dispatchPushNotification(dto: CreateNotificationDto) {
    const devicesRes = await this.db.query(
      `SELECT device_token, platform FROM user_devices WHERE user_id = $1`,
      [dto.userId]
    );

    if (devicesRes.rows.length === 0) return;

    const messages = devicesRes.rows
      .filter((d) => d.device_token && typeof d.device_token === 'string')
      .map((d) => ({
        to: d.device_token,
        sound: 'default',
        title: dto.title,
        body: dto.body,
        data: {
          category: dto.category,
          reference: dto.reference,
          ...dto.data
        }
      }));

    if (messages.length === 0) return;

    try {
      // Send to Expo Push Notifications Gateway
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(messages)
      });

      if (!response.ok) {
        this.logger.warn(`Expo push gateway returned status: ${response.status}`);
      } else {
        this.logger.log(`Dispatched ${messages.length} push notification(s) for user ${dto.userId}`);
      }
    } catch (pushErr: any) {
      this.logger.warn(`Push delivery network error: ${pushErr.message}`);
    }
  }
}
