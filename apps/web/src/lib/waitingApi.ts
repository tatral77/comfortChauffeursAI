import { dispatchRequest } from './api';

export const getBookingWaiting = (bookingId: string) => dispatchRequest('GET', `/admin/bookings/${bookingId}/waiting`);
export const getCustomerWaiting = (reference: string) => dispatchRequest('GET', `/customer/bookings/${encodeURIComponent(reference)}/waiting`);
export const saveWaitingRule = (jobId: string, data: Record<string, unknown>) => dispatchRequest('PUT', `/admin/jobs/${jobId}/waiting-rule`, data);
export const approveWaitingSession = (id: string) => dispatchRequest('POST', `/admin/waiting-sessions/${id}/approve`);
export const disputeWaitingSession = (id: string, reason: string) => dispatchRequest('POST', `/admin/waiting-sessions/${id}/dispute`, { reason });
export const adjustWaitingSession = (id: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/waiting-sessions/${id}/adjust`, data);
export const recalculateWaiting = (jobId: string, reason: string) => dispatchRequest('POST', `/admin/jobs/${jobId}/waiting/recalculate`, { reason });
