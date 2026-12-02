import { DatabaseService } from '../database/database.service';

export interface TimelineItem { at: string; kind: string; label: string; detail: string | null; actor: string | null }

const LABEL: Record<string, string> = {
  acknowledged: 'Chauffeur acknowledged the assignment', en_route: 'Chauffeur is on the way to the pickup', arrived: 'Chauffeur arrived at the pickup',
  passenger_onboard: 'Passenger on board', in_progress: 'Journey in progress', completed: 'Journey completed', no_show: 'Passenger did not show', incident: 'Incident reported'
};

const iso = (d: any) => (d ? new Date(d).toISOString() : null);

/**
 * What happened to each job and when, oldest first: every assignment (assigned, acknowledged, declined, released) and every status the
 * chauffeur set on the trip. One lookup for all the jobs given, so a board of many jobs does not query job by job.
 */
export async function jobTimelines(db: DatabaseService, jobIds: string[]): Promise<Map<string, TimelineItem[]>> {
  const out = new Map<string, TimelineItem[]>();
  for (const id of jobIds) out.set(id, []);
  if (!jobIds.length) return out;

  const [assignments, history] = await Promise.all([
    db.query(
      `SELECT a.id, a.job_id, a.assigned_at, a.acknowledged_at, a.declined_at, a.released_at, a.decline_reason, c.callsign, c.full_name, pv.registration_plate
         FROM assignments a LEFT JOIN chauffeurs c ON c.id = a.chauffeur_id LEFT JOIN physical_vehicles pv ON pv.id = a.vehicle_id
        WHERE a.job_id = ANY($1::uuid[])`, [jobIds]
    ),
    db.query(
      `SELECT h.job_id, h.assignment_id, h.new_status, h.occurred_at, h.reason, h.source, c.callsign, c.full_name
         FROM ride_status_history h LEFT JOIN chauffeurs c ON c.user_id = h.actor_user_id
        WHERE h.job_id = ANY($1::uuid[])`, [jobIds]
    )
  ]);

  const who = (r: any) => [r.full_name || r.callsign, r.registration_plate ? `(${r.registration_plate})` : ''].filter(Boolean).join(' ') || 'the chauffeur';
  const acknowledgedInHistory = new Set(history.rows.filter((h: any) => h.new_status === 'acknowledged').map((h: any) => h.assignment_id));

  for (const a of assignments.rows) {
    const list = out.get(a.job_id)!;
    list.push({ at: iso(a.assigned_at)!, kind: 'assigned', label: `Assigned to ${who(a)}`, detail: null, actor: null });
    if (a.acknowledged_at && !acknowledgedInHistory.has(a.id)) list.push({ at: iso(a.acknowledged_at)!, kind: 'acknowledged', label: `${who(a)} acknowledged the assignment`, detail: null, actor: a.full_name || a.callsign || null });
    if (a.declined_at) list.push({ at: iso(a.declined_at)!, kind: 'declined', label: `${who(a)} declined the assignment`, detail: a.decline_reason || null, actor: a.full_name || a.callsign || null });
    if (a.released_at && !a.declined_at) list.push({ at: iso(a.released_at)!, kind: 'released', label: `Assignment of ${who(a)} released`, detail: null, actor: null });
  }
  for (const h of history.rows) {
    const label = LABEL[h.new_status] || String(h.new_status).replace(/_/g, ' ').replace(/^./, (c: string) => c.toUpperCase());
    out.get(h.job_id)!.push({ at: iso(h.occurred_at)!, kind: String(h.new_status), label, detail: h.reason || (h.source === 'admin_correction' ? 'Corrected by the office' : null), actor: h.full_name || h.callsign || null });
  }
  for (const list of out.values()) list.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());
  return out;
}
