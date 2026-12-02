import { DatabaseService } from '../database/database.service';

/** A database DATE as YYYY-MM-DD in the server's own calendar (pg returns a Date at local midnight, so toISOString() could shift the day). */
export function isoDate(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}

/** Documents a vehicle must have, approved and in date, before staff can approve it. */
export const VEHICLE_DOCS: Array<{ type: string; label: string }> = [
  { type: 'mot_certificate', label: 'MOT certificate' },
  { type: 'hire_and_reward_insurance', label: 'Hire and reward insurance' },
  { type: 'v5c_logbook', label: 'V5C logbook' },
  { type: 'phv_vehicle_licence', label: 'PHV vehicle licence' }
];

/** Documents the partner themselves must have (a freelance chauffeur: their licences; a company: its operator licence). */
export const PARTNER_DOCS: Record<string, Array<{ type: string; label: string }>> = {
  independent_chauffeur: [
    { type: 'phv_driver_licence', label: 'PHV driver licence' },
    { type: 'dvla_licence', label: 'DVLA driving licence' }
  ],
  company: [{ type: 'tfl_operator_licence', label: 'TfL operator licence' }]
};

/** Document types that carry an expiry date and so must be given one when uploaded. */
export const EXPIRING_DOC_TYPES = ['mot_certificate', 'hire_and_reward_insurance', 'phv_vehicle_licence', 'phv_driver_licence', 'dvla_licence', 'tfl_operator_licence'];

/**
 * What is still missing for a vehicle (vehicleId given) or for the partner themselves (no vehicleId). Each entry is a short
 * sentence such as "MOT certificate: not uploaded". An empty list means every required document is approved and in date.
 */
export async function documentGaps(db: DatabaseService, providerId: string, providerType: string, vehicleId?: string): Promise<string[]> {
  const required = vehicleId ? VEHICLE_DOCS : PARTNER_DOCS[providerType] || [];
  if (required.length === 0) return [];
  const rows = (
    await db.query(
      vehicleId
        ? `SELECT document_type, status, expiry_date FROM compliance_documents WHERE vehicle_id = $1 AND document_type = ANY($2::text[]) ORDER BY created_at DESC`
        : `SELECT document_type, status, expiry_date FROM compliance_documents WHERE provider_id = $1 AND vehicle_id IS NULL AND chauffeur_id IS NULL AND document_type = ANY($2::text[]) ORDER BY created_at DESC`,
      [vehicleId || providerId, required.map((r) => r.type)]
    )
  ).rows;
  const today = isoDate(new Date());
  const gaps: string[] = [];
  for (const r of required) {
    const docs = rows.filter((d: any) => d.document_type === r.type);
    const good = docs.find((d: any) => d.status === 'approved' && (!d.expiry_date || isoDate(d.expiry_date) >= today));
    if (good) continue;
    if (docs.some((d: any) => d.status === 'approved')) gaps.push(`${r.label}: expired, upload the renewed document`);
    else if (docs.some((d: any) => ['pending_review', 'quarantined', 'scanning', 'upload_pending'].includes(d.status))) gaps.push(`${r.label}: waiting for review`);
    else if (docs.some((d: any) => ['rejected', 'flagged'].includes(d.status))) gaps.push(`${r.label}: rejected, upload a new one`);
    else gaps.push(`${r.label}: not uploaded`);
  }
  return gaps;
}
