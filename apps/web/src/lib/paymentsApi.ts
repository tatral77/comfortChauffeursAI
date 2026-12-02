import { dispatchRequest } from './api';

export const listRefunds = (status?: string) => dispatchRequest('GET', `/admin/refunds${status ? `?status=${status}` : ''}`);
export const refundSettings = () => dispatchRequest('GET', '/admin/refunds/settings');
export const bookingPaymentSources = (bookingId: string) => dispatchRequest('GET', `/admin/bookings/${bookingId}/payments`);
export const createRefund = (data: Record<string, unknown>) => dispatchRequest('POST', '/admin/refunds', data);
export const approveRefund = (id: string) => dispatchRequest('POST', `/admin/refunds/${id}/approve`);
export const rejectRefund = (id: string, reason: string) => dispatchRequest('POST', `/admin/refunds/${id}/reject`, { reason });
export const confirmRefundReturn = (id: string, evidence_reference: string) => dispatchRequest('POST', `/admin/refunds/${id}/confirm-return`, { evidence_reference });
export const refundSupplierShare = (id: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/refunds/${id}/supplier-share`, data);
export const refundCreditNote = (id: string) => dispatchRequest('POST', `/admin/refunds/${id}/credit-note`, {});

export const listPaymentLinks = () => dispatchRequest('GET', '/admin/payments/links');
export const createPaymentLink = (data: Record<string, unknown>) => dispatchRequest('POST', '/admin/payments/links', data);
export const cancelPaymentLink = (id: string, reason: string) => dispatchRequest('POST', `/admin/payments/links/${id}/cancel`, { reason });

export const recordCash = (data: Record<string, unknown>) => dispatchRequest('POST', '/admin/payments/cash', data);
export const listCashReceipts = (status?: string) => dispatchRequest('GET', `/admin/payments/cash${status ? `?status=${status}` : ''}`);
export const markCashBanked = (id: string, bank_reference: string) => dispatchRequest('POST', `/admin/payments/cash/${id}/banked`, { bank_reference });

export const reconcilePayments = (records: unknown[]) => dispatchRequest('POST', '/admin/payments/reconcile', { records });
export const listPaymentExceptions = () => dispatchRequest('GET', '/admin/payments/exceptions');

export const findBookings = (search: string) => dispatchRequest('GET', `/admin/bookings?search=${encodeURIComponent(search)}`);
export const getPublicLink = (token: string) => dispatchRequest('GET', `/pay/links/${token}`);
export const startPublicCheckout = (token: string) => dispatchRequest('POST', `/pay/links/${token}/session`);
export const sandboxComplete = (token: string) => dispatchRequest('POST', `/pay/links/${token}/sandbox-complete`);
export const getMyPayments = (reference: string) => dispatchRequest('GET', `/customer/bookings/${encodeURIComponent(reference)}/payments`);
