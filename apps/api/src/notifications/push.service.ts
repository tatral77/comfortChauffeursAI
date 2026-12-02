import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

export interface PushPayload {
  title: string;
  body: string;
  /** In-app screen to open when the notification is tapped, e.g. "/(admin)/booking/<id>". */
  route?: string;
  category?: string;
  reference?: string;
  data?: Record<string, unknown>;
}

const EXPO_TOKEN = /^Expo(nent)?PushToken\[[^\]\s]+\]$/;
const CHUNK = 100;

/**
 * Sends plain-text push notifications to a user's phones through the Expo push service.
 *  - Only real Expo push tokens are used (placeholder tokens from simulators are ignored).
 *  - Users who switched push off in the app are skipped.
 *  - Tokens Expo reports as DeviceNotRegistered are deleted.
 *  - PUSH_DISABLED=true sends nothing (tests); EXPO_PUSH_URL / EXPO_ACCESS_TOKEN are optional overrides.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly db: DatabaseService) {}

  static isExpoToken(token: unknown): token is string {
    return typeof token === 'string' && EXPO_TOKEN.test(token);
  }

  async sendToUser(userId: string, payload: PushPayload): Promise<number> {
    if (process.env.PUSH_DISABLED === 'true') return 0;

    const pref = await this.db.query(`SELECT push_enabled FROM notification_preferences WHERE user_id = $1`, [userId]);
    if (pref.rows.length > 0 && pref.rows[0].push_enabled === false) return 0;

    const dev = await this.db.query(`SELECT device_token FROM user_devices WHERE user_id = $1`, [userId]);
    const tokens: string[] = dev.rows.map((r: any) => r.device_token).filter(PushService.isExpoToken);
    if (tokens.length === 0) return 0;

    const unread = await this.db
      .query(`SELECT COUNT(*)::int AS n FROM user_notifications WHERE user_id = $1 AND is_read = false`, [userId])
      .then((r) => r.rows[0]?.n ?? undefined)
      .catch(() => undefined);

    const base = {
      sound: 'default',
      priority: 'high',
      channelId: 'default',
      title: payload.title.slice(0, 100),
      body: payload.body.slice(0, 240),
      badge: unread,
      data: { route: payload.route, category: payload.category, reference: payload.reference, ...(payload.data || {}) }
    };

    let sent = 0;
    for (let i = 0; i < tokens.length; i += CHUNK) {
      const batch = tokens.slice(i, i + CHUNK);
      sent += await this.post(batch.map((to) => ({ to, ...base })), batch);
    }
    return sent;
  }

  private async post(messages: Array<Record<string, unknown>>, tokens: string[]): Promise<number> {
    const url = process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send';
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

    try {
      const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        this.logger.warn(`Expo push service answered ${res.status}`);
        return 0;
      }
      const json: any = await res.json().catch(() => ({}));
      const tickets: any[] = Array.isArray(json?.data) ? json.data : [];
      let ok = 0;
      for (let i = 0; i < tickets.length; i++) {
        const t = tickets[i];
        if (t?.status === 'ok') {
          ok++;
        } else if (t?.status === 'error') {
          const code = t?.details?.error || 'unknown';
          if (code === 'DeviceNotRegistered' && tokens[i]) {
            await this.db.query(`DELETE FROM user_devices WHERE device_token = $1`, [tokens[i]]).catch(() => undefined);
            this.logger.log('Removed a push token that is no longer registered.');
          } else {
            this.logger.warn(`Push ticket error: ${code} ${t?.message || ''}`.trim());
            if (tokens[i]) {
              await this.db.query(`UPDATE user_devices SET last_error = $2 WHERE device_token = $1`, [tokens[i], String(code).slice(0, 200)]).catch(() => undefined);
            }
          }
        }
      }
      return ok;
    } catch (err: any) {
      this.logger.warn(`Push delivery failed: ${err.message}`);
      return 0;
    }
  }
}
