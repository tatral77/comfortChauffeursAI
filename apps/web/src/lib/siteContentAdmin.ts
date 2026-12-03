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

import type { AdminSiteValue, AdminTeamMember } from '@comfort-chauffeurs/contracts';

export const listTeam = () => request<AdminTeamMember[]>('/team');
export const createMember = (data: Record<string, unknown>) => request<AdminTeamMember>('/team', json('POST', data));
export const updateMember = (id: string, data: Record<string, unknown>) => request<AdminTeamMember>(`/team/${id}`, json('PUT', data));
export const deleteMember = (id: string) => request<{ deleted: boolean }>(`/team/${id}`, json('DELETE'));
export const uploadMemberPhoto = (id: string, file: File) =>
  request<AdminTeamMember>(`/team/${id}/photo`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
export const removeMemberPhoto = (id: string) => request<AdminTeamMember>(`/team/${id}/photo`, json('DELETE'));

export const listValues = () => request<AdminSiteValue[]>('/values');
export const createValue = (data: Record<string, unknown>) => request<AdminSiteValue>('/values', json('POST', data));
export const updateValue = (id: string, data: Record<string, unknown>) => request<AdminSiteValue>(`/values/${id}`, json('PUT', data));
export const deleteValue = (id: string) => request<{ deleted: boolean }>(`/values/${id}`, json('DELETE'));

/* ---- gallery ---- */
export interface AdminGalleryItem {
  id: string;
  category: string;
  title: string;
  alt: string;
  image: string;
  isPublished: boolean;
  sortOrder: number;
  /** True for a photo uploaded here; false for a photo that ships with the site. */
  uploaded: boolean;
}
export const listGallery = () => request<AdminGalleryItem[]>('/gallery');
export const addGalleryPhoto = (file: File, meta: { category: string; title: string; alt: string }) =>
  request<AdminGalleryItem>(`/gallery?${new URLSearchParams({ category: meta.category, title: meta.title, alt: meta.alt }).toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type },
    body: file
  });
export const updateGalleryPhoto = (id: string, data: Record<string, unknown>) => request<AdminGalleryItem>(`/gallery/${id}`, json('PUT', data));
export const moveGalleryPhoto = (id: string, direction: 'up' | 'down') => request<AdminGalleryItem[]>(`/gallery/${id}/move`, json('POST', { direction }));
export const deleteGalleryPhoto = (id: string) => request<{ deleted: boolean }>(`/gallery/${id}`, json('DELETE'));
