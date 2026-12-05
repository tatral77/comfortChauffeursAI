import { dispatchRequest } from './api';

export const listSupplierAccounts = () => dispatchRequest('GET', '/admin/finance/suppliers');
export const getSupplierAccount = (id: string) => dispatchRequest('GET', `/admin/finance/suppliers/${id}/account`);
export const getSupplierStatement = (id: string) => dispatchRequest('GET', `/admin/finance/suppliers/${id}/statement`);
export const listSupplierSettlements = (id: string) => dispatchRequest('GET', `/admin/finance/suppliers/${id}/settlements`);
export const listCollections = (providerId: string) => dispatchRequest('GET', `/admin/finance/collections?provider_id=${providerId}`);
export const decideCollection = (id: string, action: 'verify' | 'reject' | 'dispute' | 'reverse', text?: string) =>
  dispatchRequest('POST', `/admin/finance/collections/${id}/${action}`, action === 'verify' ? { note: text } : { reason: text });
export const createSettlement = (providerId: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/finance/suppliers/${providerId}/settlements`, data);
export const completeSettlement = (id: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/finance/settlements/${id}/complete`, data);
export const payViaStripe = (id: string) => dispatchRequest('POST', `/admin/finance/settlements/${id}/pay`);
export const payoutStatus = (providerId: string) => dispatchRequest('GET', `/admin/finance/suppliers/${providerId}/payout-status`);
export const postAdjustment = (providerId: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/finance/suppliers/${providerId}/adjustments`, data);
export const postOpeningBalance = (providerId: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/finance/suppliers/${providerId}/opening-balance`, data);
export const holdSupplier = (providerId: string, reason: string) => dispatchRequest('POST', `/admin/finance/suppliers/${providerId}/hold`, { reason });
export const releaseSupplier = (providerId: string, reason: string) => dispatchRequest('POST', `/admin/finance/suppliers/${providerId}/release-hold`, { reason });
export const reviewHolds = () => dispatchRequest('POST', '/admin/finance/supplier-accounts/review-holds');
export const myAccount = () => dispatchRequest('GET', '/supplier/account');
