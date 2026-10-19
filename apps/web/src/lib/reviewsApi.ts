import { dispatchRequest } from './api';

export const getBookingReviews = (reference: string) => dispatchRequest('GET', `/customer/bookings/${encodeURIComponent(reference)}/reviews`);
export const submitReview = (jobId: string, data: Record<string, unknown>) => dispatchRequest('POST', `/customer/jobs/${jobId}/review`, data);
export const editReview = (jobId: string, data: Record<string, unknown>) => dispatchRequest('PUT', `/customer/jobs/${jobId}/review`, data);
export const withdrawReview = (jobId: string) => dispatchRequest('DELETE', `/customer/jobs/${jobId}/review`);

export const listRideReviews = (filters: Record<string, string>) => {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  return dispatchRequest('GET', `/admin/ride-reviews${qs ? `?${qs}` : ''}`);
};
export const getRideReviewHistory = (id: string) => dispatchRequest('GET', `/admin/ride-reviews/${id}/history`);
export const moderateRideReview = (id: string, action: 'hide' | 'restore' | 'dismiss', reason: string) =>
  dispatchRequest('POST', `/admin/ride-reviews/${id}/${action}`, { reason });
