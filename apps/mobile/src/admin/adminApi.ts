import { api } from '../api/client';

/**
 * Staff endpoints used by the admin area of the app. They are the same endpoints the website admin uses,
 * so permissions are enforced by the API (a role that may not do something gets a 403, shown as a message).
 */
const j = (data: unknown) => JSON.stringify(data);
const qs = (o: Record<string, string | number | undefined>) => {
  const p = Object.entries(o).filter(([, v]) => v !== undefined && v !== '');
  return p.length ? `?${p.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}` : '';
};

export const adminApi = {
  // overview
  dashboard: () => api.request<any>('/admin/dashboard'),

  // bookings
  bookings: (status?: string, search?: string) => api.request<any[]>(`/admin/bookings${qs({ status, search })}`),
  booking: (id: string) => api.request<any>(`/admin/bookings/${encodeURIComponent(id)}`),
  saveNotes: (id: string, internalNotes: string) =>
    api.request<any>(`/admin/bookings/${encodeURIComponent(id)}/notes`, { method: 'PATCH', body: j({ internalNotes }) }),
  quotesForBooking: (bookingId: string) => api.request<any[]>(`/admin/bookings/${encodeURIComponent(bookingId)}/quotes`),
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
  messages: (bookingId: string) => api.request<any[]>(`/messages/booking/${encodeURIComponent(bookingId)}`),
  sendMessage: (bookingId: string, message: string, visibility: 'customer' | 'internal') =>
    api.request<any>(`/messages/booking/${encodeURIComponent(bookingId)}`, { method: 'POST', body: j({ message, visibility }) }),
  allQuotes: (status?: string) => api.request<any[]>(`/admin/quotes${qs({ status })}`),

  // dispatch
  dispatch: () => api.request<any>('/admin/dispatch'),
  assign: (data: { job_id: string; vehicle_id: string; chauffeur_id: string; notes?: string }) =>
    api.request<any>('/admin/assignments', { method: 'POST', body: j(data) }),
  reassign: (jobId: string, data: { new_vehicle_id: string; new_chauffeur_id: string; reason: string }) =>
    api.request<any>(`/admin/assignments/${encodeURIComponent(jobId)}/reassign`, { method: 'POST', body: j(data) }),
  release: (jobId: string, reason: string) =>
    api.request<any>(`/admin/assignments/${encodeURIComponent(jobId)}/release`, { method: 'POST', body: j({ reason }) }),
  resolveTask: (taskId: string) => api.request<any>(`/admin/dispatch/tasks/${encodeURIComponent(taskId)}/resolve`, { method: 'POST' }),
  resolveAllTasks: () => api.request<any>('/admin/dispatch/tasks/resolve-all', { method: 'POST' }),

  // fleet and chauffeurs
  vehicles: () => api.request<any[]>('/admin/resources/vehicles'),
  updateVehicle: (id: string, data: Record<string, unknown>) =>
    api.request<any>(`/admin/fleet/vehicles/${encodeURIComponent(id)}`, { method: 'PUT', body: j(data) }),
  chauffeurs: () => api.request<any[]>('/admin/resources/chauffeurs'),
  leaveRequests: () => api.request<any[]>('/admin/resources/leave-requests'),
  reviewLeave: (id: string, status: 'approved' | 'rejected', notes?: string) =>
    api.request<any>(`/admin/resources/leave-requests/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ status, notes }) }),
  defects: () => api.request<any[]>('/admin/resources/defects'),
  resolveDefect: (id: string, action_taken: string) =>
    api.request<any>(`/admin/resources/defects/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: j({ action_taken }) }),

  // enquiries and customers
  enquiries: () => api.request<any[]>('/admin/enquiries'),
  resendEnquiry: (id: string) => api.request<any>(`/admin/enquiries/${encodeURIComponent(id)}/resend`, { method: 'POST' }),
  customers: () => api.request<any[]>('/admin/customers'),

  // partners and compliance
  applications: (status?: string) => api.request<any[]>(`/admin/providers/applications${qs({ status })}`),
  reviewApplication: (id: string, data: { action: 'approve' | 'reject' | 'request_information'; notes?: string; rejectionReason?: string }) =>
    api.request<any>(`/admin/providers/applications/${encodeURIComponent(id)}/review`, { method: 'POST', body: j(data) }),
  documents: (status?: string) => api.request<any[]>(`/admin/providers/documents${qs({ status })}`),
  reviewDocument: (id: string, action: 'approved' | 'rejected' | 'flagged', notes?: string) =>
    api.request<any>(`/admin/providers/documents/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ action, notes }) }),

  // finance
  financeSummary: () => api.request<any>('/finance/reports/summary'),
  payables: () => api.request<any[]>('/admin/finance/payables'),
  reviewPayable: (id: string, action: 'approve' | 'hold', holdReason?: string) =>
    api.request<any>(`/admin/finance/payables/${encodeURIComponent(id)}/review`, { method: 'POST', body: j({ action, holdReason }) }),

  // website content
  testimonials: () => api.request<any[]>('/admin/site/testimonials'),
  updateTestimonial: (id: string, data: Record<string, unknown>) =>
    api.request<any>(`/admin/site/testimonials/${encodeURIComponent(id)}`, { method: 'PUT', body: j(data) }),

  // audit and notifications
  audit: (limit = 50) => api.request<any[]>(`/admin/audit${qs({ limit })}`),
  complianceCheck: () => api.request<{ sent: number }>('/api/v1/notifications/compliance-check', { method: 'POST' })
};

export type StaffFeature =
  | 'bookings' | 'dispatch' | 'fleet' | 'enquiries' | 'customers' | 'partners' | 'finance' | 'reviews' | 'audit';

/** Which roles may open each area (mirrors the API's own role rules). */
const ACCESS: Record<StaffFeature, string[]> = {
  bookings: ['admin', 'operations', 'customer_support'],
  dispatch: ['admin', 'operations'],
  fleet: ['admin', 'operations'],
  enquiries: ['admin', 'operations', 'customer_support'],
  customers: ['admin', 'operations', 'customer_support'],
  partners: ['admin', 'operations'],
  finance: ['admin', 'finance'],
  reviews: ['admin', 'operations', 'content_editor'],
  audit: ['admin']
};

export const canAccess = (roles: string[] | undefined, feature: StaffFeature): boolean =>
  !!roles && roles.some((r) => ACCESS[feature].includes(r));
