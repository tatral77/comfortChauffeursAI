/**
 * Browser-side client for the staff fleet endpoints. Requests go through the same-origin gateway
 * (/api/proxy), which attaches the HttpOnly session cookie.
 */
import type { Vehicle, VehicleImage } from '@comfort-chauffeurs/contracts';

const BASE = '/api/proxy/admin/fleet';

export type AdminListing = Vehicle & { fleetCount?: number; imageCount?: number };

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

export const listListings = () => request<AdminListing[]>('/listings');
export const getListing = (id: string) => request<AdminListing>(`/listings/${id}`);
export const createListing = (data: Record<string, unknown>) => request<AdminListing>('/listings', json('POST', data));
export const updateListing = (id: string, data: Record<string, unknown>) => request<AdminListing>(`/listings/${id}`, json('PUT', data));
export const deleteListing = (id: string) => request<{ deleted: boolean }>(`/listings/${id}`, json('DELETE'));

export const uploadImage = (listingId: string, file: File, alt = '') =>
  request<VehicleImage>(`/listings/${listingId}/images?alt=${encodeURIComponent(alt)}`, {
    method: 'POST',
    headers: { 'Content-Type': file.type },
    body: file
  });
export const setPrimaryImage = (listingId: string, imageId: string) =>
  request<AdminListing>(`/listings/${listingId}/images/${imageId}/primary`, json('POST'));
export const reorderImages = (listingId: string, imageIds: string[]) =>
  request<AdminListing>(`/listings/${listingId}/images-order`, json('PUT', { imageIds }));
export const updateImageAlt = (listingId: string, imageId: string, altText: string) =>
  request<VehicleImage>(`/listings/${listingId}/images/${imageId}`, json('PUT', { altText }));
export const deleteImage = (listingId: string, imageId: string) =>
  request<AdminListing>(`/listings/${listingId}/images/${imageId}`, json('DELETE'));

export type FleetVehicle = Record<string, any>;
export const getFleetVehicle = (id: string) => request<FleetVehicle>(`/vehicles/${id}`);
export const createFleetVehicle = (data: Record<string, unknown>) => request<FleetVehicle>('/vehicles', json('POST', data));
export const updateFleetVehicle = (id: string, data: Record<string, unknown>) => request<FleetVehicle>(`/vehicles/${id}`, json('PUT', data));

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const IMAGE_MAX_MB = 8;

/** Returns an error message when the file cannot be uploaded, otherwise null. */
export function checkImageFile(file: File): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return `${file.name}: only JPEG, PNG and WebP images are accepted.`;
  if (file.size > IMAGE_MAX_MB * 1024 * 1024) return `${file.name}: images must be ${IMAGE_MAX_MB} MB or smaller.`;
  return null;
}
