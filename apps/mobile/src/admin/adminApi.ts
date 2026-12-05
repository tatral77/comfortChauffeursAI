import { api } from '../api/client';

/**
 * Staff endpoints used by the admin area of the app. They are the same endpoints the website admin uses,
 * so permissions are enforced by the API (a role that may not do something gets a 403, shown as a message).
 */
const j = (data: unknown) => JSON.stringify(data);

/** The same record can come back twice (for example a job joined to several assignments); lists must show each id once. */
export const uniq = <T extends { id?: unknown }>(rows: T[] | null | undefined): T[] => {
  const seen = new Set<unknown>();
  return (rows || []).filter((r) => {
    if (r?.id === undefined || r?.id === null) return true;
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
};
const listReq = (path: string) => api.request<any[]>(path).then((r) => uniq(r));
const qs = (o: Record<string, string | number | undefined>) => {
  const p = Object.entries(o).filter(([, v]) => v !== undefined && v !== '');
  return p.length ? `?${p.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}` : '';
};

export const adminApi = {
  // overview
  dashboard: () => api.request<any>('/admin/dashboard').then((d) => ({ ...d, recentBookings: uniq(d?.recentBookings) })),

  // bookings
  bookings: (status?: string, search?: string, limit?: number) => listReq(`/admin/bookings${qs({ status, search, limit })}`),
  bookingCounts: (search?: string) => api.request<{ total: number; counts: Record<string, number> }>(`/admin/booking-counts${qs({ search })}`),
  booking: (id: string) => api.request<any>(`/admin/bookings/${encodeURIComponent(id)}`),
  saveNotes: (id: string, internalNotes: string) =>
    api.request<any>(`/admin/bookings/${encodeURIComponent(id)}/notes`, { method: 'PATCH', body: j({ internalNotes }) }),
  quotesForBooking: (bookingId: string) => listReq(`/admin/bookings/${encodeURIComponent(bookingId)}/quotes`),
  createDraftQuote: (data: unknown) => api.request<any>('/quotes/draft', { method: 'POST', body: j(data) }),
  issueQuote: (id: string) => api.request<any>(`/quotes/${encodeURIComponent(id)}/issue`, { method: 'POST' }),
  sendQuoteEmail: (id: string) => api.request<any>(`/quotes/${encodeURIComponent(id)}/send-email`, { method: 'POST' }),
  reviewChange: (id: string, approve: boolean, staffNotes?: string) =>
    api.request<any>(`/requests/change/${encodeURIComponent(id)}/review`, { method: 'PATCH', body: j({ approve, staffNotes }) }),
  reviewCancellation: (id: string, approve: boolean, staffNotes?: string, cancellationFeePence?: number) =>
    api.request<any>(`/requests/cancellation/${encodeURIComponent(id)}/review`, {
      method: 'PATCH',
      body: j({ approve, staffNotes, ...(cancellationFeePence !== undefined ? { cancellationFeePence } : {}) })
    }),
  messages: (bookingId: string) => listReq(`/messages/booking/${encodeURIComponent(bookingId)}`),
  sendMessage: (bookingId: string, message: string, visibility: 'customer' | 'internal') =>
    api.request<any>(`/messages/booking/${encodeURIComponent(bookingId)}`, { method: 'POST', body: j({ message, visibility }) }),
  allQuotes: (status?: string) => listReq(`/admin/quotes${qs({ status })}`),

  // payment links (card links sent to customers)
  paymentLinks: () => api.request<any[]>('/admin/payments/links'),
  cancelPaymentLink: (id: string, reason: string) => api.request<any>(`/admin/payments/links/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: j({ reason }) }),

  // dispatch
  dispatch: () =>
    api.request<any>('/admin/dispatch').then((d) => ({
      ...d,
      unassigned_jobs: uniq(d?.unassigned_jobs),
      timeline_jobs: uniq(d?.timeline_jobs),
      vehicles: uniq(d?.vehicles),
      chauffeurs: uniq(d?.chauffeurs),
      escalation_tasks: uniq(d?.escalation_tasks)
    })),
  eligible: (jobId: string) => api.request<any>(`/admin/dispatch/jobs/${encodeURIComponent(jobId)}/eligible`),
  assign: (data: { job_id: string; vehicle_id: string; chauffeur_id: string; notes?: string; override_reason?: string; compensation_type?: string; compensation_pence?: number }) =>
    api.request<any>('/admin/assignments', { method: 'POST', body: j(data) }),
  reassign: (jobId: string, data: { new_vehicle_id: string; new_chauffeur_id: string; reason: string; override_reason?: string }) =>
    api.request<any>(`/admin/assignments/${encodeURIComponent(jobId)}/reassign`, { method: 'POST', body: j(data) }),
  release: (jobId: string, reason: string) =>
    api.request<any>(`/admin/assignments/${encodeURIComponent(jobId)}/release`, { method: 'POST', body: j({ reason }) }),
  resolveTask: (taskId: string) => api.request<any>(`/admin/dispatch/tasks/${encodeURIComponent(taskId)}/resolve`, { method: 'POST' }),
  resolveAllTasks: () => api.request<any>('/admin/dispatch/tasks/resolve-all', { method: 'POST' }),

  // fleet and chauffeurs
  vehicles: () => listReq('/admin/resources/vehicles'),
  updateVehicle: (id: string, data: Record<string, unknown>) =>
    api.request<any>(`/admin/fleet/vehicles/${encodeURIComponent(id)}`, { method: 'PUT', body: j(data) }),
  chauffeurs: () => listReq('/admin/resources/chauffeurs'),
  leaveRequests: () => listReq('/admin/resources/leave-requests'),
  reviewLeave: (id: string, status: 'approved' | 'rejected', notes?: string) =>
    api.request<any>(`/admin/resources/leave-requests/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ status, notes }) }),
  defects: () => listReq('/admin/resources/defects'),
  resolveDefect: (id: string, action_taken: string) =>
    api.request<any>(`/admin/resources/defects/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: j({ action_taken }) }),

  // enquiries and customers
  enquiries: () => listReq('/admin/enquiries'),
  resendEnquiry: (id: string) => api.request<any>(`/admin/enquiries/${encodeURIComponent(id)}/resend`, { method: 'POST' }),
  customers: () => listReq('/admin/customers'),

  // partners and compliance
  applications: (status?: string) => listReq(`/admin/providers/applications${qs({ status })}`),
  reviewApplication: (id: string, data: { action: 'approve' | 'reject' | 'request_information'; notes?: string; rejectionReason?: string }) =>
    api.request<any>(`/admin/providers/applications/${encodeURIComponent(id)}/review`, { method: 'POST', body: j(data) }),
  documents: (status?: string) => listReq(`/admin/providers/documents${qs({ status })}`),
  reviewDocument: (id: string, action: 'approved' | 'rejected' | 'flagged', notes?: string) =>
    api.request<any>(`/admin/providers/documents/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ action, notes }) }),

  // partners (approved suppliers)
  partners: (status?: string, q?: string) => listReq(`/admin/partners${qs({ status, q })}`),
  setPartnerStatus: (id: string, status: 'active' | 'suspended' | 'inactive', reason?: string) =>
    api.request<any>(`/admin/partners/${encodeURIComponent(id)}/status`, { method: 'POST', body: j({ status, reason }) }),

  // finance
  financeSummary: () => api.request<any>('/finance/reports/summary'),
  payables: () => listReq('/admin/finance/payables'),
  reviewPayable: (id: string, action: 'approve' | 'hold', holdReason?: string) =>
    api.request<any>(`/admin/finance/payables/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ action, holdReason }) }),

  // live board, availability, marketplace
  board: (filters: Record<string, string | undefined> = {}) => api.request<any>(`/admin/dispatch/board${qs(filters)}`),
  setAvailability: (chauffeurId: string, body: Record<string, unknown>) =>
    api.request<any>(`/admin/resources/chauffeurs/${encodeURIComponent(chauffeurId)}/availability`, { method: 'PUT', body: j(body) }),
  groups: () => listReq('/admin/dispatch-groups'),
  groupMembers: (id: string) => api.request<any>(`/admin/dispatch-groups/${encodeURIComponent(id)}/members`),
  syncGroup: (id: string) => api.request<any>(`/admin/dispatch-groups/${encodeURIComponent(id)}/sync-eligibility`, { method: 'POST' }),
  updateGroupMember: (groupId: string, providerId: string, body: Record<string, unknown>) =>
    api.request<any>(`/admin/dispatch-groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(providerId)}`, { method: 'PUT', body: j(body) }),
  publish: (jobId: string, body: Record<string, unknown>) => api.request<any>(`/admin/jobs/${encodeURIComponent(jobId)}/opportunities`, { method: 'POST', body: j(body) }),
  opportunities: (status?: string) => listReq(`/admin/opportunities${qs({ status })}`),
  comparison: (id: string) => api.request<any>(`/admin/opportunities/${encodeURIComponent(id)}/comparison`),
  opportunity: (id: string) => api.request<any>(`/admin/opportunities/${encodeURIComponent(id)}`),
  award: (id: string, quotationId: string, reason: string, agreedRatePence?: number) =>
    api.request<any>(`/admin/opportunities/${encodeURIComponent(id)}/approve`, { method: 'POST', body: j({ quotation_id: quotationId, reason, agreed_rate_pence: agreedRatePence }) }),
  rejectResponse: (id: string, quotationId: string, reason: string) =>
    api.request<any>(`/admin/opportunities/${encodeURIComponent(id)}/reject`, { method: 'POST', body: j({ quotation_id: quotationId, reason }) }),
  withdrawOpportunity: (id: string, reason: string) =>
    api.request<any>(`/admin/opportunities/${encodeURIComponent(id)}/withdraw`, { method: 'POST', body: j({ reason }) }),

  // booking operations
  createStaffBooking: (data: Record<string, unknown>) => api.request<any>('/admin/staff-bookings', { method: 'POST', body: j(data) }),
  editJob: (jobId: string, data: Record<string, unknown>) => api.request<any>(`/admin/jobs/${encodeURIComponent(jobId)}`, { method: 'PATCH', body: j(data) }),
  addVehicle: (bookingId: string, data: Record<string, unknown>) => api.request<any>(`/admin/bookings/${encodeURIComponent(bookingId)}/jobs`, { method: 'POST', body: j(data) }),
  cancelJob: (jobId: string, reason: string) => api.request<any>(`/admin/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', body: j({ reason }) }),
  waiting: (bookingId: string) => api.request<any>(`/admin/bookings/${encodeURIComponent(bookingId)}/waiting`),
  waitingDecision: (sessionId: string, action: 'approve' | 'dispute' | 'adjust', body: Record<string, unknown> = {}) =>
    api.request<any>(`/admin/waiting-sessions/${encodeURIComponent(sessionId)}/${action}`, { method: 'POST', body: j(body) }),
  paymentSources: (bookingId: string) => api.request<any>(`/admin/bookings/${encodeURIComponent(bookingId)}/payments`),
  /** Creates a payment link for what is unpaid (or a part) and emails it to the customer. */
  emailPaymentLink: (bookingId: string, amountPence?: number) => api.request<any>(`/admin/bookings/${encodeURIComponent(bookingId)}/payment-link`, { method: 'POST', body: j(amountPence ? { amount_pence: amountPence } : {}) }),
  createPaymentLink: (data: Record<string, unknown>) => api.request<any>('/admin/payments/links', { method: 'POST', body: j(data) }),
  recordCash: (data: Record<string, unknown>) => api.request<any>('/admin/payments/cash', { method: 'POST', body: j(data) }),
  vehicleOptions: () => api.request<any[]>('/vehicles'),
  reportList: () => api.request<Array<{ name: string; kind: string }>>('/admin/reports'),
  report: (name: string, params: Record<string, string | undefined> = {}) => {
    const qs = Object.entries(params).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
    return api.request<any>(`/admin/reports/${encodeURIComponent(name)}${qs ? `?${qs}` : ''}`);
  },

  // supplier accounts
  supplierAccounts: () => listReq('/admin/finance/suppliers'),
  supplierAccount: (id: string) => api.request<any>(`/admin/finance/suppliers/${encodeURIComponent(id)}/account`),
  supplierStatement: (id: string) => api.request<any>(`/admin/finance/suppliers/${encodeURIComponent(id)}/statement`),
  supplierCollections: (id: string) => api.request<any[]>(`/admin/finance/collections?provider_id=${encodeURIComponent(id)}`),
  decideCollection: (id: string, action: 'verify' | 'reject' | 'dispute', text?: string) =>
    api.request<any>(`/admin/finance/collections/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: j(action === 'verify' ? { note: text } : { reason: text }) }),
  supplierSettlements: (id: string) => api.request<any[]>(`/admin/finance/suppliers/${encodeURIComponent(id)}/settlements`),
  createSettlement: (id: string, data: Record<string, unknown>) => api.request<any>(`/admin/finance/suppliers/${encodeURIComponent(id)}/settlements`, { method: 'POST', body: j(data) }),
  completeSettlement: (id: string, data: Record<string, unknown>) => api.request<any>(`/admin/finance/settlements/${encodeURIComponent(id)}/complete`, { method: 'POST', body: j(data) }),
  remittanceLink: (settlementId: string) => api.request<any>(`/admin/finance/settlements/${encodeURIComponent(settlementId)}/payment-link`, { method: 'POST' }),

  // refunds
  refunds: () => listReq('/admin/refunds'),
  refundSources: (bookingId: string) => api.request<any>(`/admin/bookings/${encodeURIComponent(bookingId)}/payments`),
  createRefund: (data: Record<string, unknown>) => api.request<any>('/admin/refunds', { method: 'POST', body: j(data) }),
  approveRefund: (id: string) => api.request<any>(`/admin/refunds/${encodeURIComponent(id)}/approve`, { method: 'POST' }),
  rejectRefund: (id: string, reason: string) => api.request<any>(`/admin/refunds/${encodeURIComponent(id)}/reject`, { method: 'POST', body: j({ reason }) }),
  confirmRefundReturn: (id: string, evidence_reference: string) =>
    api.request<any>(`/admin/refunds/${encodeURIComponent(id)}/confirm-return`, { method: 'POST', body: j({ evidence_reference }) }),

  // website content
  testimonials: () => listReq('/admin/site/testimonials'),
  updateTestimonial: (id: string, data: Record<string, unknown>) =>
    api.request<any>(`/admin/site/testimonials/${encodeURIComponent(id)}`, { method: 'PUT', body: j(data) }),

  // audit and notifications
  audit: (limit = 50) => listReq(`/admin/audit${qs({ limit })}`),
  complianceCheck: () => api.request<{ sent: number }>('/api/v1/notifications/compliance-check', { method: 'POST' })
};

export type StaffFeature =
  | 'bookings' | 'quotes' | 'payments' | 'dispatch' | 'fleet' | 'enquiries' | 'customers' | 'partners' | 'finance' | 'refunds' | 'marketplace' | 'supplierAccounts' | 'newBooking' | 'reviews' | 'audit' | 'reports';

/** Which roles may open each area (mirrors the API's own role rules). */
const ACCESS: Record<StaffFeature, string[]> = {
  bookings: ['admin', 'operations', 'customer_support'],
  quotes: ['admin', 'operations', 'customer_support'],
  payments: ['admin', 'finance', 'operations', 'customer_support'],
  dispatch: ['admin', 'operations'],
  fleet: ['admin', 'operations'],
  enquiries: ['admin', 'operations', 'customer_support'],
  customers: ['admin', 'operations', 'customer_support'],
  partners: ['admin', 'operations'],
  finance: ['admin', 'finance'],
  refunds: ['admin', 'finance', 'operations'],
  marketplace: ['admin', 'operations'],
  supplierAccounts: ['admin', 'finance'],
  newBooking: ['admin', 'operations', 'customer_support'],
  reviews: ['admin', 'operations', 'content_editor'],
  audit: ['admin'],
  reports: ['admin', 'operations', 'finance']
};

export const canAccess = (roles: string[] | undefined, feature: StaffFeature): boolean =>
  !!roles && roles.some((r) => ACCESS[feature].includes(r));
