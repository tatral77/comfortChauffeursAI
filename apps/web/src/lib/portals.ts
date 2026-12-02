const STAFF = ['admin', 'operations', 'finance', 'customer_support', 'content_editor'];

/** Where a signed-in person belongs, by role. Staff first, then chauffeurs, then partners, then clients. */
export function portalFor(roles: string[] = []): { href: string; label: string } {
  if (roles.some((r) => STAFF.includes(r))) return { href: '/admin/dashboard', label: 'Staff portal' };
  if (roles.includes('company_chauffeur')) return { href: '/chauffeur/dashboard', label: 'Chauffeur portal' };
  if (roles.includes('external_chauffeur')) return { href: '/external-chauffeur/dashboard', label: 'Partner portal' };
  if (roles.includes('partner_company_coordinator') || roles.includes('partner_company_finance')) return { href: '/partner-company/dashboard', label: 'Partner portal' };
  return { href: '/customer/dashboard', label: 'Client portal' };
}
