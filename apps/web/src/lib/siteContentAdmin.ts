/** Browser-side client for staff management of home page reviews and headline figures (via the same-origin gateway). */
import type { AdminSiteStat, AdminTestimonial } from '@comfort-chauffeurs/contracts';

const BASE = '/api/proxy/admin/site';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { ...init, cache: 'no-store' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = body?.error?.message || body?.message;
    throw new Error(Array.isArray(msg) ? msg.join('; ') : msg || `Request failed (${res.status}).`);
  }
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: data === undefined ? undefined : JSON.stringify(data)
});

export const listTestimonials = () => request<AdminTestimonial[]>('/testimonials');
export const createTestimonial = (data: Record<string, unknown>) => request<AdminTestimonial>('/testimonials', json('POST', data));
export const updateTestimonial = (id: string, data: Record<string, unknown>) => request<AdminTestimonial>(`/testimonials/${id}`, json('PUT', data));
export const deleteTestimonial = (id: string) => request<{ deleted: boolean }>(`/testimonials/${id}`, json('DELETE'));

export const listStats = () => request<AdminSiteStat[]>('/stats');
export const createStat = (data: Record<string, unknown>) => request<AdminSiteStat>('/stats', json('POST', data));
export const updateStat = (id: string, data: Record<string, unknown>) => request<AdminSiteStat>(`/stats/${id}`, json('PUT', data));
export const deleteStat = (id: string) => request<{ deleted: boolean }>(`/stats/${id}`, json('DELETE'));

export const SOURCE_LABELS: Record<string, string> = {
  direct: 'Told us directly',
  google: 'Google review',
  trustpilot: 'Trustpilot',
  tripadvisor: 'Tripadvisor',
  email: 'Email',
  previous_website: 'Previous website',
  other: 'Other'
};
