import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';

export type AutoJoin = 'off' | 'pending' | 'approved';
export const AUTO_JOIN_MODES: AutoJoin[] = ['off', 'pending', 'approved'];

/**
 * Where a partner stands in each supplier group, and the admin-controlled auto-join setting.
 *  - A partner can only be in a group when an approved, in-date vehicle of theirs fits it (OpportunitiesService.providerEligibility,
 *    the same rule the group screens use), so nobody joins on paper alone.
 *  - Auto-join (off by default): when staff approve a vehicle, the partner is added to every group they are now eligible for,
 *    either as "pending" (staff approve) or straight in as "approved". Groups that switched automatic membership off are skipped.
 */
@Injectable()
export class PartnerGroupsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly opportunities: OpportunitiesService
  ) {}

  async getSettings(): Promise<{ autoJoin: AutoJoin }> {
    const v = (await this.db.query(`SELECT value FROM business_settings WHERE key = 'partners'`)).rows[0]?.value || {};
    return { autoJoin: AUTO_JOIN_MODES.includes(v.autoJoin) ? v.autoJoin : 'off' };
  }

  async setSettings(actorId: string, autoJoin: string) {
    if (!AUTO_JOIN_MODES.includes(autoJoin as AutoJoin)) throw new BadRequestException('autoJoin must be off, pending or approved.');
    const before = await this.getSettings();
    await this.db.query(
      `INSERT INTO business_settings (key, value, updated_by_user_id, updated_at) VALUES ('partners', $1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $1, updated_by_user_id = $2, updated_at = NOW()`,
      [JSON.stringify({ autoJoin }), actorId]
    );
    if (before.autoJoin !== autoJoin) {
      await this.db.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state)
         VALUES ($1, 'staff', 'partner_settings', 'partners', 'partner_settings.auto_join_changed', $2, $3)`,
        [actorId, JSON.stringify(before), JSON.stringify({ autoJoin })]
      );
    }
    return { autoJoin };
  }

  /** The areas a partner covers (used when a group names a service area). */
  async getCoverage(providerId: string) {
    const r = await this.db.query(`SELECT area_name, postcodes FROM provider_coverage WHERE provider_id = $1 AND is_active = true ORDER BY area_name`, [providerId]);
    return r.rows.map((x: any) => ({ areaName: x.area_name, postcodes: Array.isArray(x.postcodes) ? x.postcodes : [] }));
  }

  /** Replaces the whole list. Validated; the change is audited when staff make it. */
  async setCoverage(providerId: string, areas: Array<{ areaName?: string; postcodes?: string[] | string }>, actorId?: string) {
    if (!Array.isArray(areas) || areas.length > 20) throw new BadRequestException('Send a list of up to 20 areas.');
    const clean: Array<{ areaName: string; postcodes: string[] }> = [];
    for (const a of areas) {
      const name = String(a?.areaName ?? '').trim();
      if (name.length < 2 || name.length > 100) throw new BadRequestException('Each area needs a name of 2 to 100 characters.');
      const raw = Array.isArray(a.postcodes) ? a.postcodes : String(a.postcodes ?? '').split(',');
      const codes = raw.map((c) => String(c).trim().toUpperCase()).filter(Boolean);
      if (codes.length > 50 || codes.some((c) => c.length > 10 || !/^[A-Z0-9 ]+$/.test(c))) throw new BadRequestException('Postcodes must be letters and numbers only (for example W1, SW11, TW6).');
      clean.push({ areaName: name, postcodes: codes });
    }
    const before = await this.getCoverage(providerId);
    await this.db.transaction(async (client) => {
      await client.query(`DELETE FROM provider_coverage WHERE provider_id = $1`, [providerId]);
      for (const a of clean) {
        await client.query(`INSERT INTO provider_coverage (provider_id, area_name, postcodes, is_active) VALUES ($1, $2, $3, true)`, [providerId, a.areaName, JSON.stringify(a.postcodes)]);
      }
    });
    if (actorId) {
      await this.db.query(
        `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, previous_state, new_state) VALUES ($1, 'staff', 'partner', $2, 'partner.coverage_changed', $3, $4)`,
        [actorId, providerId, JSON.stringify(before), JSON.stringify(clean)]
      );
    }
    return clean;
  }

  /** Every active group with this partner's membership and whether (and why not) they are eligible. */
  async groupsFor(providerId: string) {
    const exists = (await this.db.query(`SELECT 1 FROM providers WHERE id = $1`, [providerId])).rows.length;
    if (!exists) throw new NotFoundException('Partner not found.');
    const groups = (await this.db.query(`SELECT * FROM dispatch_groups WHERE is_active = true ORDER BY name`)).rows;
    const members = (await this.db.query(`SELECT * FROM dispatch_group_members WHERE provider_id = $1`, [providerId])).rows;
    const out = [];
    for (const g of groups) {
      const e = await this.opportunities.providerEligibility(this.db, providerId, g);
      const m = members.find((x: any) => x.group_id === g.id);
      out.push({
        groupId: g.id,
        name: g.name,
        vehicleCategory: g.vehicle_category,
        vehicleMake: g.vehicle_make,
        vehicleModel: g.vehicle_model,
        serviceArea: g.service_area,
        autoMembership: !!g.auto_membership,
        membership: m ? { status: m.status, isPreferred: m.is_preferred, rank: m.preference_rank, reason: m.suspended_reason } : null,
        eligible: e.eligible,
        reasons: e.reasons,
        matchingVehicles: e.vehicles.length
      });
    }
    return out;
  }

  /**
   * Looks at every group after a partner's vehicle has been approved (or on request). With auto-join off it only tells staff what
   * the partner is now eligible for; with it on, it also adds them. Returns what it did. Never throws into the caller's flow.
   */
  async afterVehicleApproved(providerId: string, actorId?: string): Promise<{ joined: string[]; eligible: string[]; mode: AutoJoin }> {
    const { autoJoin } = await this.getSettings();
    const result = { joined: [] as string[], eligible: [] as string[], mode: autoJoin };
    try {
      const prov = (await this.db.query(`SELECT id, business_name, type FROM providers WHERE id = $1`, [providerId])).rows[0];
      if (!prov) return result;
      const groups = await this.groupsFor(providerId);
      for (const g of groups) {
        if (!g.eligible || g.membership) continue; // already in (or removed from) this group: staff decisions are not overridden
        if (autoJoin !== 'off' && g.autoMembership) {
          await this.db.query(
            `INSERT INTO dispatch_group_members (group_id, provider_id, status, approved_by, approved_at)
             VALUES ($1, $2, $3, $4, ${autoJoin === 'approved' ? 'NOW()' : 'NULL'}) ON CONFLICT (group_id, provider_id) DO NOTHING`,
            [g.groupId, providerId, autoJoin, autoJoin === 'approved' ? actorId || null : null]
          );
          await this.db.query(
            `INSERT INTO audit_events (actor_user_id, actor_role, entity_type, entity_id, action, new_state, metadata)
             VALUES ($1, 'system', 'dispatch_group', $2, 'dispatch_group.member_auto_joined', $3, $4)`,
            [actorId || null, g.groupId, JSON.stringify({ providerId, status: autoJoin }), JSON.stringify({ mode: autoJoin })]
          );
          result.joined.push(g.name);
        } else {
          result.eligible.push(g.name);
        }
      }

      const route = '/(admin)/partners';
      if (result.joined.length) {
        await this.notifications.notifyRoles({
          title: autoJoin === 'approved' ? 'Partner joined supplier groups' : 'Partner added to groups: approval needed',
          body: `${prov.business_name}: ${result.joined.join(', ')}.${autoJoin === 'pending' ? ' Approve them in Supplier Marketplace.' : ''}`.slice(0, 220),
          category: 'alert',
          route
        });
        if (autoJoin === 'approved') {
          const users = await this.db.query(`SELECT DISTINCT user_id FROM provider_memberships WHERE provider_id = $1 AND status = 'active'`, [providerId]);
          for (const u of users.rows) {
            await this.notifications.createNotification({ userId: u.user_id, title: 'You can now receive jobs', body: `You have joined: ${result.joined.join(', ')}.`.slice(0, 200), category: 'alert', route: prov.type === 'company' ? '/(partner-company)' : '/(external-chauffeur)' });
          }
        }
      }
      if (result.eligible.length) {
        await this.notifications.notifyRoles({
          title: 'Partner is now eligible for supplier groups',
          body: `${prov.business_name} can be added to: ${result.eligible.join(', ')}.`.slice(0, 220),
          category: 'alert',
          route
        });
      }
    } catch {
      /* the vehicle decision is already saved; staff can still add the partner by hand */
    }
    return result;
  }
}
