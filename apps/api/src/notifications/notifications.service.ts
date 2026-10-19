import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PushService } from './push.service';

export interface CreateNotificationDto {
  userId: string;
  title: string;
  body: string;
  category?: 'message' | 'booking_update' | 'quote' | 'dispatch' | 'alert' | string;
  reference?: string;
  data?: Record<string, any>;
  /** Screen to open when the push notification is tapped, e.g. "/(admin)/booking/<id>". */
  route?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly push: PushService
  ) {}

  async getUserNotifications(userId: string, limit = 50) {
    const res = await this.db.query(
      `SELECT id, user_id, title, body, category, reference, data, is_read, read_at, created_at
       FROM user_notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, Math.min(Math.max(limit || 50, 1), 100)]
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

  /** Stores an in-app notification and sends the same text as a push notification to the user's phones. */
  async createNotification(dto: CreateNotificationDto) {
    try {
      const data = { ...(dto.data || {}), ...(dto.route ? { route: dto.route } : {}) };
      const res = await this.db.query(
        `INSERT INTO user_notifications (user_id, title, body, category, reference, data)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, user_id, title, body, category, reference, data, is_read, created_at`,
        [dto.userId, dto.title, dto.body, dto.category || 'message', dto.reference || null, JSON.stringify(data)]
      );

      // Push is best-effort and never delays or fails the action that caused it.
      this.push
        .sendToUser(dto.userId, {
          title: dto.title,
          body: dto.body,
          route: dto.route,
          category: dto.category,
          reference: dto.reference,
          data: dto.data
        })
        .catch((err) => this.logger.warn(`Push dispatch failed for user ${dto.userId}: ${err.message}`));

      return res.rows[0];
    } catch (err: any) {
      this.logger.error(`Failed to create user notification: ${err.message}`);
      return null;
    }
  }

  /** Notifies every user holding one of the roles (default: the operations staff). Never throws. */
  async notifyRoles(dto: Omit<CreateNotificationDto, 'userId'>, roles: string[] = ['admin', 'operations'], excludeUserId?: string) {
    try {
      const staff = await this.db.query(`SELECT DISTINCT user_id FROM role_memberships WHERE role = ANY($1::text[])`, [roles]);
      for (const s of staff.rows) {
        if (excludeUserId && s.user_id === excludeUserId) continue;
        await this.createNotification({ ...dto, userId: s.user_id });
      }
    } catch (err: any) {
      this.logger.warn(`notifyRoles failed: ${err.message}`);
    }
  }

  /** Notifies a company chauffeur by their chauffeur record id. Never throws. */
  async notifyChauffeur(chauffeurId: string, dto: Omit<CreateNotificationDto, 'userId'>) {
    try {
      const r = await this.db.query(`SELECT user_id FROM chauffeurs WHERE id = $1`, [chauffeurId]);
      if (r.rows[0]?.user_id) await this.createNotification({ ...dto, userId: r.rows[0].user_id });
    } catch (err: any) {
      this.logger.warn(`notifyChauffeur failed: ${err.message}`);
    }
  }

  async getPreferences(userId: string) {
    const r = await this.db.query(`SELECT push_enabled FROM notification_preferences WHERE user_id = $1`, [userId]);
    const devices = await this.db.query(`SELECT device_token FROM user_devices WHERE user_id = $1`, [userId]);
    return {
      pushEnabled: r.rows.length ? r.rows[0].push_enabled : true,
      registeredDevices: devices.rows.filter((d: any) => PushService.isExpoToken(d.device_token)).length
    };
  }

  async setPreferences(userId: string, pushEnabled: boolean) {
    await this.db.query(
      `INSERT INTO notification_preferences (user_id, push_enabled, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET push_enabled = $2, updated_at = NOW()`,
      [userId, pushEnabled]
    );
    return this.getPreferences(userId);
  }

  /** Sends a test notification to the caller so they can confirm push works on their phone. */
  async sendTest(userId: string) {
    const created = await this.createNotification({
      userId,
      title: 'Comfort Chauffeurs test notification',
      body: 'If you can read this on your phone, push notifications are working.',
      category: 'alert'
    });
    return { sent: !!created, ...(await this.getPreferences(userId)) };
  }
}
