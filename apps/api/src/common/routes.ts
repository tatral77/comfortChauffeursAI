/**
 * The phone workspace a supplier user lives in: a company coordinator uses the company workspace, a freelance chauffeur the
 * partner chauffeur workspace. Notification deep links must open a screen the person is allowed to use.
 */
export type SupplierPage = '' | '/jobs' | '/earnings';

export function supplierRouteFor(providerType: string | null | undefined, page: SupplierPage = ''): string {
  return `/(${providerType === 'company' ? 'partner-company' : 'external-chauffeur'})${page}`;
}

export async function supplierRoute(db: { query: (sql: string, params?: unknown[]) => Promise<any> }, providerId: string, page: SupplierPage = ''): Promise<string> {
  const r = await db.query(`SELECT type FROM providers WHERE id = $1`, [providerId]);
  return supplierRouteFor(r.rows[0]?.type, page);
}
