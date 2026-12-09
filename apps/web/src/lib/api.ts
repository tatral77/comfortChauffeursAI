import {
  Vehicle,
  SEED_VEHICLES,
  CreateBookingRequestDto,
  BookingResponseDto,
  CreateContactEnquiryDto,
  ContactEnquiryResponseDto,
  QuoteVersionDto,
  CreateDraftQuoteDto,
  ChangeRequestDto,
  CancellationRequestDto,
  BookingMessageDto,
  CmsPageDto,
  UpdateCmsPageDto,
  Testimonial,
  SiteStat,
  TeamMember,
  SiteValue
} from '@comfort-chauffeurs/contracts';
import { authHeader } from './auth';

// Server components call NestJS directly; the browser only talks to the same-origin gateway
// (/api/proxy), which attaches the HttpOnly session cookie. No API URL or token reaches the client.
const SERVER_API_BASE = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:4000';
const API_BASE = typeof window === 'undefined' ? SERVER_API_BASE : '/api/proxy';

/* PUBLIC API */
export async function getVehicles(): Promise<Vehicle[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/vehicles`, {
      // Always fresh: a cached copy served once after it expires showed old vehicle photos until the next refresh.
      cache: 'no-store'
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {}
  return SEED_VEHICLES.filter((v) => v.active);
}

export interface GoogleReviewsData {
  available: boolean;
  rating?: number;
  total?: number;
  mapsUrl?: string;
  writeReviewUrl?: string;
  reviews?: { author: string; rating: number; text: string; when: string }[];
}

/** The business's Google rating and reviews. { available: false } when not set up or Google cannot be reached. */
export async function getGoogleReviews(): Promise<GoogleReviewsData> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/places/google-reviews`, { next: { revalidate: 3600 } });
    if (res.ok) return await res.json();
  } catch {
    /* Google reviews are optional: the page simply omits the section */
  }
  return { available: false };
}

/** Published customer reviews for the home page. Empty when none are published (or the API is unreachable). */
export async function getTestimonials(): Promise<Testimonial[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/testimonials`, { next: { revalidate: 60 } });
    if (res.ok) return await res.json();
  } catch (err) {}
  return [];
}

/** Published gallery photos, in the order set in Admin > Gallery. Returns null when the list cannot be read (the page then uses its built-in photos). */
export async function getGallery(): Promise<{ id: string; category: string; title: string; alt: string; image: string }[] | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/gallery`, { next: { revalidate: 60 } });
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list)) return list;
    }
  } catch (err) {}
  return null;
}

/** Published team members for the About page. */
export async function getTeam(): Promise<TeamMember[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/team`, { next: { revalidate: 60 } });
    if (res.ok) return await res.json();
  } catch (err) {}
  return [];
}

/** Published company values for the About page. */
export async function getSiteValues(): Promise<SiteValue[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/site-values`, { next: { revalidate: 60 } });
    if (res.ok) return await res.json();
  } catch (err) {}
  return [];
}

/** A published CMS page, or null when it does not exist, is a draft, or is empty. */
export async function getPublishedCmsPage(slug: string): Promise<CmsPageDto | null> {
  try {
    const res = await fetch(`${API_BASE}/cms/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (!res.ok) return null;
    const page = (await res.json()) as CmsPageDto;
    return page.content && page.content.trim() ? page : null;
  } catch (err) {
    return null;
  }
}

/** Published headline figures for the home page. */
export async function getSiteStats(): Promise<SiteStat[]> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/site-stats`, { next: { revalidate: 60 } });
    if (res.ok) return await res.json();
  } catch (err) {}
  return [];
}

export async function getVehicleBySlug(slug: string): Promise<Vehicle | null> {
  try {
    const res = await fetch(`${API_BASE}/api/v1/vehicles/${slug}`, {
      // Always fresh: a cached copy served once after it expires showed old vehicle photos until the next refresh.
      cache: 'no-store'
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {}
  return SEED_VEHICLES.find((v) => v.slug === slug && v.active) || null;
}

export async function submitBookingRequest(
  data: CreateBookingRequestDto,
  idempotencyKey?: string
): Promise<BookingResponseDto> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...authHeader()
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const res = await fetch(`${API_BASE}/api/v1/booking-requests`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data)
  });

  const body = await res.json();
  if (!res.ok) {
    const errorMsg =
      body.error?.message ||
      (Array.isArray(body.message) ? body.message.join(', ') : body.message) ||
      'Failed to submit booking request.';
    throw new Error(errorMsg);
  }

  return body;
}

/** A fresh CAPTCHA image (SVG text) and its signed token for the public contact form. */
export async function getContactCaptcha(): Promise<{ token: string; svg: string }> {
  const res = await fetch(`${API_BASE}/api/v1/contact-enquiries/captcha`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Could not load the security check. Please refresh the page.');
  return res.json();
}

export async function submitContactEnquiry(
  data: CreateContactEnquiryDto,
  idempotencyKey?: string
): Promise<ContactEnquiryResponseDto> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const res = await fetch(`${API_BASE}/api/v1/contact-enquiries`, {
    method: 'POST',
    headers,
    body: JSON.stringify(data)
  });

  const body = await res.json();
  if (!res.ok) {
    const errorMsg =
      body.error?.message ||
      (Array.isArray(body.message) ? body.message.join(', ') : body.message) ||
      'Failed to send message.';
    throw new Error(errorMsg);
  }

  return body;
}

/* CUSTOMER PORTAL API */
export async function claimBooking(bookingReference: string, token: string) {
  const res = await fetch(`${API_BASE}/claims/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ bookingReference, token })
  });

  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to claim booking.');
  return body;
}

export async function requestClaimToken(bookingReference: string) {
  const res = await fetch(`${API_BASE}/claims/request-token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ bookingReference })
  });

  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to request token.');
  return body;
}

export async function getCustomerBookings() {
  const res = await fetch(`${API_BASE}/customer/bookings`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch bookings.');
  return body;
}

export async function getCustomerBooking(reference: string) {
  const res = await fetch(`${API_BASE}/customer/bookings/${reference}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch booking details.');
  return body;
}

export async function getQuote(id: string): Promise<QuoteVersionDto> {
  const res = await fetch(`${API_BASE}/quotes/${id}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch quote.');
  return body;
}

export async function acceptQuote(id: string) {
  const res = await fetch(`${API_BASE}/quotes/${id}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({})
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to accept quote.');
  return body;
}

export async function declineQuote(id: string, reason?: string) {
  const res = await fetch(`${API_BASE}/quotes/${id}/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ reason })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to decline quote.');
  return body;
}

export async function submitChangeRequest(bookingId: string, requestType: string, details: string): Promise<ChangeRequestDto> {
  const res = await fetch(`${API_BASE}/requests/change`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ bookingId, requestType, details })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit change request.');
  return body;
}

export async function submitCancellationRequest(bookingId: string, reason: string): Promise<CancellationRequestDto> {
  const res = await fetch(`${API_BASE}/requests/cancellation`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ bookingId, reason })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit cancellation request.');
  return body;
}

export async function getBookingMessages(bookingId: string): Promise<BookingMessageDto[]> {
  const res = await fetch(`${API_BASE}/messages/booking/${bookingId}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch messages.');
  return body;
}

export async function sendBookingMessage(bookingId: string, message: string, visibility?: 'customer' | 'internal'): Promise<BookingMessageDto> {
  const res = await fetch(`${API_BASE}/messages/booking/${bookingId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ message, visibility })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to send message.');
  return body;
}

/* ADMIN PORTAL API */
export async function getAdminDashboard() {
  const res = await fetch(`${API_BASE}/admin/dashboard`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch admin dashboard.');
  return body;
}

export async function getAdminBookings(status?: string, search?: string, limit?: number) {
  const params = new URLSearchParams();
  if (status) params.append('status', status);
  if (search) params.append('search', search);
  if (limit) params.append('limit', String(limit));

  const res = await fetch(`${API_BASE}/admin/bookings?${params.toString()}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch bookings.');
  return body;
}

export async function getAdminBooking(id: string) {
  const res = await fetch(`${API_BASE}/admin/bookings/${id}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch booking.');
  return body;
}

export async function updateAdminInternalNotes(id: string, internalNotes: string) {
  const res = await fetch(`${API_BASE}/admin/bookings/${id}/notes`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ internalNotes })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to update internal notes.');
  return body;
}

export async function getAdminEnquiries() {
  const res = await fetch(`${API_BASE}/admin/enquiries`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch enquiries.');
  return body;
}

export async function resendAdminEnquiry(id: string) {
  const res = await fetch(`${API_BASE}/admin/enquiries/${id}/resend`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to resend enquiry.');
  return body;
}

export async function getAdminQuotes(status?: string) {
  const params = new URLSearchParams();
  if (status) params.append('status', status);

  const res = await fetch(`${API_BASE}/admin/quotes?${params.toString()}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch quotes.');
  return body;
}

export async function createDraftQuote(data: CreateDraftQuoteDto): Promise<QuoteVersionDto> {
  const res = await fetch(`${API_BASE}/quotes/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to create quote.');
  return body;
}

export async function deleteDraftQuote(quoteId: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/quotes/${quoteId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to remove the draft.');
  return body;
}

export async function issueQuote(quoteId: string): Promise<QuoteVersionDto> {
  const res = await fetch(`${API_BASE}/quotes/${quoteId}/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to issue quote.');
  return body;
}

export async function sendQuoteEmail(quoteId: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch(`${API_BASE}/quotes/${quoteId}/send-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to send quotation email.');
  return body;
}

export async function getAdminAuditLogs(limit = 50) {
  const res = await fetch(`${API_BASE}/admin/audit?limit=${limit}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch audit logs.');
  return body;
}

export async function getAdminCustomers() {
  const res = await fetch(`${API_BASE}/admin/customers`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch customers.');
  return body;
}

export async function getAdminCmsPages(): Promise<CmsPageDto[]> {
  const res = await fetch(`${API_BASE}/cms/admin/pages`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch CMS pages.');
  return body;
}

export async function updateAdminCmsPage(slug: string, data: UpdateCmsPageDto): Promise<CmsPageDto> {
  const res = await fetch(`${API_BASE}/cms/admin/pages/${slug}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to update CMS page.');
  return body;
}

/* ==================== PHASE 3: DISPATCH & CHAUFFEUR CLIENT API ==================== */

export async function getDispatchOverview() {
  const res = await fetch(`${API_BASE}/admin/dispatch`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch dispatch overview.');
  return body;
}

export async function assignJob(data: {
  job_id: string;
  vehicle_id: string;
  chauffeur_id: string;
  buffer_before_minutes?: number;
  buffer_after_minutes?: number;
  notes?: string;
  compensation_type?: string;
  compensation_pence?: number;
  compensation_notes?: string;
  override_reason?: string;
}) {
  const res = await fetch(`${API_BASE}/admin/assignments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to assign job.');
  return body;
}

export async function reassignJob(jobId: string, data: { new_vehicle_id: string; new_chauffeur_id: string; reason: string; compensation_type?: string; compensation_pence?: number; override_reason?: string }) {
  const res = await fetch(`${API_BASE}/admin/assignments/${jobId}/reassign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to reassign job.');
  return body;
}

export async function releaseAssignment(jobId: string, reason: string) {
  const res = await fetch(`${API_BASE}/admin/assignments/${jobId}/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ reason })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to release assignment.');
  return body;
}

export async function resolveDispatchTask(taskId: string) {
  const res = await fetch(`${API_BASE}/admin/dispatch/tasks/${taskId}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to resolve task.');
  return body;
}

export async function resolveAllDispatchTasks() {
  const res = await fetch(`${API_BASE}/admin/dispatch/tasks/resolve-all`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to resolve all tasks.');
  return body;
}

export async function getChauffeurVehicles() {
  const res = await fetch(`${API_BASE}/chauffeur/vehicles`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch vehicles.');
  return body;
}

export async function getAdminVehicles() {
  const res = await fetch(`${API_BASE}/admin/resources/vehicles`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch vehicles.');
  return body;
}

export async function createAdminVehicle(data: any) {
  const res = await fetch(`${API_BASE}/admin/resources/vehicles`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to create vehicle.');
  return body;
}

export async function getAdminChauffeurs() {
  const res = await fetch(`${API_BASE}/admin/resources/chauffeurs`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch chauffeurs.');
  return body;
}

export async function createAdminChauffeur(data: any) {
  const res = await fetch(`${API_BASE}/admin/resources/chauffeurs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to create chauffeur.');
  return body;
}

export async function getAdminLeaveRequests() {
  const res = await fetch(`${API_BASE}/admin/resources/leave-requests`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch leave requests.');
  return body;
}

export async function reviewAdminLeaveRequest(id: string, data: { status: 'approved' | 'rejected'; notes?: string }) {
  const res = await fetch(`${API_BASE}/admin/resources/leave-requests/${id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to review leave request.');
  return body;
}

export async function getAdminDefectReports() {
  const res = await fetch(`${API_BASE}/admin/resources/defects`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch defects.');
  return body;
}

export async function resolveAdminDefectReport(id: string, action_taken: string) {
  const res = await fetch(`${API_BASE}/admin/resources/defects/${id}/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ action_taken })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to resolve defect report.');
  return body;
}

/* --- CHAUFFEUR PORTAL CLIENT API --- */

export async function getChauffeurJobs() {
  const res = await fetch(`${API_BASE}/chauffeur/jobs`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch chauffeur jobs.');
  return body;
}

export async function getChauffeurJobById(id: string) {
  const res = await fetch(`${API_BASE}/chauffeur/jobs/${id}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch job details.');
  return body;
}

export async function progressChauffeurJob(id: string, action: string, data?: { notes?: string; location_lat?: number; location_lng?: number; occurred_at?: string }) {
  const res = await fetch(`${API_BASE}/chauffeur/jobs/${id}/actions/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data || {})
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to update job status.');
  return body;
}

export async function submitChauffeurVehicleCheck(data: any) {
  const res = await fetch(`${API_BASE}/chauffeur/vehicle-checks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit vehicle check.');
  return body;
}

export async function submitChauffeurDefect(data: { vehicle_id: string; severity: 'minor' | 'major' | 'critical'; description: string }) {
  const res = await fetch(`${API_BASE}/chauffeur/defects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to report defect.');
  return body;
}

export async function submitChauffeurExpense(data: { job_id: string; category: string; amount_pence: number; receipt_reference?: string }) {
  const res = await fetch(`${API_BASE}/chauffeur/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit expense.');
  return body;
}

export async function getChauffeurAvailability() {
  const res = await fetch(`${API_BASE}/chauffeur/availability`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch availability.');
  return body;
}

export async function requestChauffeurLeave(data: { start_date: string; end_date: string; reason: string }) {
  const res = await fetch(`${API_BASE}/chauffeur/leave-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit leave request.');
  return body;
}

export async function getChauffeurProfile() {
  const res = await fetch(`${API_BASE}/chauffeur/profile`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch chauffeur profile.');
  return body;
}

/* PHASE 4: EXTERNAL CHAUFFEURS & PARTNER COMPANIES API */

export async function applyPartner(data: any) {
  const res = await fetch(`${API_BASE}/api/v1/work-with-us/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit application.');
  return body;
}

export async function getMyApplications() {
  const res = await fetch(`${API_BASE}/api/v1/work-with-us/applications/mine`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch applications.');
  return body;
}

export async function submitPartnerApplication(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/work-with-us/applications/${id}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit application.');
  return body;
}

export async function getAdminPartnerApplications(status?: string) {
  const url = status ? `${API_BASE}/api/v1/admin/providers/applications?status=${status}` : `${API_BASE}/api/v1/admin/providers/applications`;
  const res = await fetch(url, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch admin partner applications.');
  return body;
}

export async function reviewPartnerApplication(id: string, data: any) {
  const res = await fetch(`${API_BASE}/api/v1/admin/providers/applications/${id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to review application.');
  return body;
}

export const DOCUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * Secure two-step upload: 1) send metadata, the server returns a one-time upload path;
 * 2) PUT the raw file there. The server validates the type, scans the bytes and only then stores
 * them in a private bucket. The browser never chooses a storage path or URL.
 */
export async function uploadComplianceDocument(data: {
  file: File;
  documentType: string;
  documentName?: string;
  expiryDate?: string;
  applicationId?: string;
  vehicleId?: string;
}) {
  const { file } = data;
  if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error('Only PDF, JPEG and PNG files are accepted.');
  }
  if (file.size === 0 || file.size > DOCUMENT_MAX_BYTES) {
    throw new Error('Files must be between 1 byte and 10 MB.');
  }

  const initRes = await fetch(`${API_BASE}/api/v1/providers/documents/uploads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      documentType: data.documentType,
      documentName: data.documentName || file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      expiryDate: data.expiryDate || undefined,
      applicationId: data.applicationId || undefined,
      vehicleId: data.vehicleId || undefined
    })
  });
  const init = await initRes.json().catch(() => ({}));
  if (!initRes.ok) {
    const m = init.error?.message || init.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'Failed to start the upload.');
  }

  const putRes = await fetch(`${API_BASE}${init.upload.path.replace(/^\/api\/v1/, '/api/v1')}`, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file
  });
  const done = await putRes.json().catch(() => ({}));
  if (!putRes.ok) {
    const m = done.error?.message || done.message;
    throw new Error(Array.isArray(m) ? m.join(', ') : m || 'Upload failed.');
  }
  return done;
}

export async function getMyComplianceDocuments() {
  const res = await fetch(`${API_BASE}/api/v1/providers/documents`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch compliance documents.');
  return body;
}

export async function getDocumentDownloadUrl(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/providers/documents/${id}/download`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to generate download URL.');
  return body;
}

export async function getAllComplianceDocuments(status?: string) {
  const url = status ? `${API_BASE}/api/v1/admin/providers/documents?status=${status}` : `${API_BASE}/api/v1/admin/providers/documents`;
  const res = await fetch(url, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch compliance documents.');
  return body;
}

export async function reviewComplianceDocument(id: string, data: any) {
  const res = await fetch(`${API_BASE}/api/v1/admin/providers/documents/${id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to review document.');
  return body;
}

export async function getMyOffers() {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/offers`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch offers.');
  return body;
}

export async function acceptOffer(id: string) {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/offers/${id}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to accept offer.');
  return body;
}

export async function declineOffer(id: string, reason: string) {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/offers/${id}/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ reason })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to decline offer.');
  return body;
}

export async function getExternalJobs() {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/jobs`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch external jobs.');
  return body;
}

export async function allocateCompanyResources(jobId: string, data: { chauffeurId: string; vehicleId: string }) {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/jobs/${jobId}/allocate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to allocate resources.');
  return body;
}

export async function substituteCompanyResources(jobId: string, data: { newChauffeurId: string; newVehicleId: string; reason: string }) {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/jobs/${jobId}/substitute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to substitute resources.');
  return body;
}

export async function getCompanyChauffeurs() {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/chauffeurs`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch company chauffeurs.');
  return body;
}

export async function linkCompanyChauffeur(chauffeurId: string) {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/chauffeurs/${encodeURIComponent(chauffeurId.trim())}/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to link chauffeur.');
  return body;
}

export async function getCompanyVehicles() {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/vehicles`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch company vehicles.');
  return body;
}

export async function linkCompanyVehicle(vehicleId: string) {
  const res = await fetch(`${API_BASE}/api/v1/partner-company/vehicles/${encodeURIComponent(vehicleId.trim())}/link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to link vehicle.');
  return body;
}

export async function submitSupplierInvoice(data: any) {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/invoices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit invoice.');
  return body;
}

export async function getMySupplierInvoices() {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/invoices`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch invoices.');
  return body;
}

export async function getMyEarnings() {
  const res = await fetch(`${API_BASE}/api/v1/external-chauffeur/earnings`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch earnings.');
  return body;
}

export async function getAllPayables() {
  const res = await fetch(`${API_BASE}/api/v1/admin/finance/payables`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch payables.');
  return body;
}

export async function reviewPayable(id: string, data: { action: 'approve' | 'hold'; holdReason?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/admin/finance/payables/${id}/review`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to review payable.');
  return body;
}

export async function recordSettlementBatch(data: { batchReference: string; payableIds: string[]; manualSettlementNotes: string; currency?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/admin/finance/settlements`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to record settlement batch.');
  return body;
}

export async function updateBankDetails(data: { accountName: string; bankName: string; sortCode: string; accountNumber: string }) {
  const res = await fetch(`${API_BASE}/api/v1/providers/bank-details`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to update bank details.');
  return body;
}

/* PHASE 5: COMPREHENSIVE MULTI-VEHICLE & EVENT BOOKINGS */
export async function saveComprehensiveDraft(data: { stepCompleted: number; draftPayload: Record<string, any>; guestRecoveryToken?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/drafts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to save draft.');
  return body;
}

export async function getComprehensiveDraft(guestToken?: string) {
  const query = guestToken ? `?token=${encodeURIComponent(guestToken)}` : '';
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/drafts${query}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to load draft.');
  return body;
}

export async function createComprehensiveBooking(data: any) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to create comprehensive booking.');
  return body;
}

export async function getComprehensiveBooking(referenceOrId: string) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/${referenceOrId}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch comprehensive booking.');
  return body;
}

export async function issueItineraryQuote(bookingId: string, data: any) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/${bookingId}/quotes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to issue itinerary quote.');
  return body;
}

export async function acceptItineraryRevision(bookingId: string, expectedRevisionNumber: number) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/${bookingId}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ expectedRevisionNumber })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to accept itinerary revision.');
  return body;
}

export async function submitVariationRequest(bookingId: string, data: any) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/${bookingId}/variations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to submit variation request.');
  return body;
}

export async function submitPartialCancellation(bookingId: string, data: { cancelledJobIds: string[]; reason: string; cancellationFeePence?: number }) {
  const res = await fetch(`${API_BASE}/api/v1/comprehensive-bookings/${bookingId}/cancel-partial`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to cancel selected jobs.');
  return body;
}


export async function listComprehensiveBookings(params: { status?: string; search?: string } = {}) {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  const res = await fetch(`${API_BASE}/api/v1/admin/comprehensive-bookings${qs.toString() ? `?${qs}` : ''}`, { headers: { ...authHeader() } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to load event bookings.');
  return body as any[];
}

export async function decideComprehensiveVariation(bookingId: string, variationId: string, decision: 'approved' | 'rejected', notes: string) {
  const res = await fetch(`${API_BASE}/api/v1/admin/comprehensive-bookings/${bookingId}/variations/${variationId}/decide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ decision, notes })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to record the decision.');
  return body;
}

// ==========================================
// PHASE 6: FINANCE, PAYMENTS & SETTLEMENTS
// ==========================================

export async function calculatePricing(data: any) {
  const res = await fetch(`${API_BASE}/api/v1/finance/pricing/calculate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to calculate price.');
  return body;
}

export async function createPaymentIntent(data: { bookingId: string; revisionId?: string; paymentType?: 'full' | 'deposit' | 'balance'; paymentMethod?: string; idempotencyKey?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/payments/intents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to initialize payment.');
  return body;
}

/** Sandbox checkout only: asks the API (not the browser) to settle our own pending payment attempt. */
export async function confirmSandboxPayment(externalReference: string) {
  const res = await fetch(`${API_BASE}/api/v1/finance/payments/sandbox/confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ externalReference })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Payment confirmation failed. Please try again.');
  return body;
}

export async function getCustomerInvoices(bookingId?: string) {
  const url = bookingId ? `${API_BASE}/api/v1/finance/invoices?bookingId=${bookingId}` : `${API_BASE}/api/v1/finance/invoices`;
  const res = await fetch(url, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch invoices.');
  return body;
}

export async function createCustomerInvoice(data: { bookingId: string; revisionId?: string; billingName?: string; billingEmail?: string; billingAddress?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/invoices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to generate invoice.');
  return body;
}

export async function createCreditNote(data: { invoiceId: string; amountPence: number; reason: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/credit-notes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to issue credit note.');
  return body;
}

export async function requestRefund(data: { bookingId: string; transactionId: string; amountPence: number; reason: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/refunds`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to process refund.');
  return body;
}

export async function createSettlementBatch(data: { batchReference?: string; payableIds: string[]; paymentMethod?: string; manualSettlementNotes?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/settlements/batches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data)
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to create settlement batch.');
  return body;
}

export async function executePayoutBatch(batchId: string, data?: { payoutMethod?: string }) {
  const res = await fetch(`${API_BASE}/api/v1/finance/settlements/batches/${batchId}/payout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify(data || {})
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to execute payout.');
  return body;
}

export async function getFinancialReportsSummary() {
  const res = await fetch(`${API_BASE}/api/v1/finance/reports/summary`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch financial reports.');
  return body;
}

/* NOTIFICATIONS API */
export async function getNotifications(limit = 50): Promise<{ notifications: any[]; unreadCount: number }> {
  const res = await fetch(`${API_BASE}/api/v1/notifications?limit=${limit}`, {
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to fetch notifications.');
  return body;
}

export async function markNotificationAsRead(id: string): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/api/v1/notifications/${encodeURIComponent(id)}/read`, {
    method: 'PATCH',
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to mark notification as read.');
  return body;
}

export async function markAllNotificationsAsRead(): Promise<{ success: boolean }> {
  const res = await fetch(`${API_BASE}/api/v1/notifications/mark-all-read`, {
    method: 'POST',
    headers: { ...authHeader() }
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error?.message || body.message || 'Failed to mark all notifications as read.');
  return body;
}





export async function dispatchRequest(method: string, path: string, body?: unknown) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...authHeader() },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.message || json.message || 'Request failed.');
  return json;
}

/** Dispatch board grouped by unassigned / offered externally / assigned / in progress / completed / cancelled. */
export function getDispatchBoard(filters: Record<string, string>) {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  return dispatchRequest('GET', `/admin/dispatch/board${qs ? `?${qs}` : ''}`);
}
export const getEligibleChauffeurs = (jobId: string) => dispatchRequest('GET', `/admin/dispatch/jobs/${jobId}/eligible`);
export const getAssignmentHistory = (jobId: string) => dispatchRequest('GET', `/admin/dispatch/jobs/${jobId}/assignments`);
export const getDispatchSettings = () => dispatchRequest('GET', '/admin/dispatch/settings');
export const setChauffeurAvailability = (
  chauffeurId: string,
  data: { availability_status?: string; availability_note?: string; unavailable_until?: string | null; service_areas?: string[] }
) => dispatchRequest('PUT', `/admin/resources/chauffeurs/${chauffeurId}/availability`, data);

// ---- Dispatch groups, opportunities and the supplier marketplace ---------------------------------

export const listDispatchGroups = () => dispatchRequest('GET', '/admin/dispatch-groups');
export const createDispatchGroup = (data: Record<string, unknown>) => dispatchRequest('POST', '/admin/dispatch-groups', data);
export const updateDispatchGroup = (id: string, data: Record<string, unknown>) => dispatchRequest('PUT', `/admin/dispatch-groups/${id}`, data);
export const getGroupMembers = (id: string) => dispatchRequest('GET', `/admin/dispatch-groups/${id}/members`);
export const syncGroupEligibility = (id: string) => dispatchRequest('POST', `/admin/dispatch-groups/${id}/sync-eligibility`);
export const updateGroupMember = (groupId: string, providerId: string, data: Record<string, unknown>) =>
  dispatchRequest('PUT', `/admin/dispatch-groups/${groupId}/members/${providerId}`, data);
export const publishOpportunity = (jobId: string, data: Record<string, unknown>) => dispatchRequest('POST', `/admin/jobs/${jobId}/opportunities`, data);
export const listOpportunities = (status?: string) => dispatchRequest('GET', `/admin/opportunities${status ? `?status=${status}` : ''}`);
export const getOpportunity = (id: string) => dispatchRequest('GET', `/admin/opportunities/${id}`);
export const approveOpportunityResponse = (id: string, quotationId: string, reason?: string, agreedRatePence?: number) =>
  dispatchRequest('POST', `/admin/opportunities/${id}/approve`, { quotation_id: quotationId, reason, agreed_rate_pence: agreedRatePence });
export const listGroupModels = () => dispatchRequest('GET', '/admin/dispatch-groups/models');
export const setSupplierFavourite = (providerId: string, favourite: boolean) => dispatchRequest('PUT', `/admin/suppliers/${providerId}/favourite`, { favourite });
export const getChauffeurBalance = (providerId: string) => dispatchRequest('GET', `/admin/finance/suppliers/${providerId}/balance`);
export const getMyChauffeurBalance = () => dispatchRequest('GET', '/supplier/balance');
export const rejectOpportunityResponse = (id: string, quotationId: string, reason: string) =>
  dispatchRequest('POST', `/admin/opportunities/${id}/reject`, { quotation_id: quotationId, reason });
export const withdrawOpportunity = (id: string, reason: string) => dispatchRequest('POST', `/admin/opportunities/${id}/withdraw`, { reason });

export const getSupplierOpportunities = () => dispatchRequest('GET', '/supplier/opportunities');
export const acceptSupplierOpportunity = (id: string, vehicleId?: string) =>
  dispatchRequest('POST', `/supplier/opportunities/${id}/accept`, vehicleId ? { vehicle_id: vehicleId } : {});
export const withdrawSupplierResponse = (id: string) => dispatchRequest('POST', `/supplier/opportunities/${id}/withdraw-response`);

export const getSupplierOptions = (id: string) => dispatchRequest('GET', `/supplier/opportunities/${id}/options`);
export const submitSupplierQuotation = (id: string, data: Record<string, unknown>) => dispatchRequest('PUT', `/supplier/opportunities/${id}/quotation`, data);
export const getOpportunityComparison = (id: string) => dispatchRequest('GET', `/admin/opportunities/${id}/comparison`);

/* PARTNERS (suppliers): staff directory, detail, edit and status */
export const getPartners = (filters: Record<string, string> = {}) => {
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
  return dispatchRequest('GET', `/admin/partners${qs ? `?${qs}` : ''}`);
};
export const getPartner = (id: string) => dispatchRequest('GET', `/admin/partners/${id}`);
export const updatePartner = (id: string, data: Record<string, unknown>) => dispatchRequest('PATCH', `/admin/partners/${id}`, data);
export const setPartnerStatus = (id: string, status: string, reason?: string) => dispatchRequest('POST', `/admin/partners/${id}/status`, { status, reason });

/* PARTNER VEHICLES (freelance chauffeur / company coordinator, own provider only) */
export const getSupplierVehicleMeta = () => dispatchRequest('GET', '/supplier/vehicles/meta');
export const getSupplierVehicles = () => dispatchRequest('GET', '/supplier/vehicles');
export const createSupplierVehicle = (data: Record<string, unknown>) => dispatchRequest('POST', '/supplier/vehicles', data);
export const updateSupplierVehicle = (id: string, data: Record<string, unknown>) => dispatchRequest('PUT', `/supplier/vehicles/${id}`, data);
export const removeSupplierVehicle = (id: string) => dispatchRequest('DELETE', `/supplier/vehicles/${id}`);
export const reviewVehicleLink = (linkId: string, decision: 'approve' | 'reject' | 'suspend', reason?: string) =>
  dispatchRequest('POST', `/admin/providers/resource-links/${linkId}/${decision}`, { reason });
export const getPartnerGroups = (id: string) => dispatchRequest('GET', `/admin/partners/${id}/groups`);
export const checkPartnerGroups = (id: string) => dispatchRequest('POST', `/admin/partners/${id}/groups/check`);
export const getPartnerSettings = () => dispatchRequest('GET', '/admin/partners/settings');
export const setPartnerSettings = (autoJoin: string) => dispatchRequest('PUT', '/admin/partners/settings', { autoJoin });
export const setPartnerCoverage = (id: string, areas: Array<{ areaName: string; postcodes: string[] }>) => dispatchRequest('PUT', `/admin/partners/${id}/coverage`, { areas });
export const getSupplierEligibility = () => dispatchRequest('GET', '/supplier/vehicles/eligibility');
export const getSupplierCoverage = () => dispatchRequest('GET', '/supplier/vehicles/coverage');
export const setSupplierCoverage = (areas: Array<{ areaName: string; postcodes: string[] }>) => dispatchRequest('PUT', '/supplier/vehicles/coverage', { areas });

export const getMyChangeRequests = () => dispatchRequest('GET', '/supplier/changes');
export const submitPartnerChange = (body: { changes: Record<string, string>; reason: string; documentIds: string[] }) => dispatchRequest('POST', '/supplier/changes', body);
export const withdrawChangeRequest = (id: string) => dispatchRequest('DELETE', `/supplier/changes/${id}`);
export const getPartnerChanges = (providerId: string) => dispatchRequest('GET', `/admin/partner-changes?providerId=${providerId}`);
export const decidePartnerChange = (id: string, action: 'approve' | 'reject', note?: string) => dispatchRequest('POST', `/admin/partner-changes/${id}/decision`, { action, note });
