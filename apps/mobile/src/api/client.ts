import Constants from 'expo-constants';
import { Platform, NativeModules } from 'react-native';
import {
  AuthResponseDto,
  LoginDto,
  RegisterDto,
  UserProfile,
  RegisterDeviceDto
} from '@comfort-chauffeurs/contracts';
import { authStorage } from '../auth/storage';

function getDefaultApiUrl(): string {
  // 1. In React Native / Expo development mode, extract Metro bundler host from scriptURL
  // scriptURL looks like: "http://192.168.8.102:8081/index.bundle?platform=android..."
  try {
    const scriptURL = (NativeModules as any)?.SourceCode?.scriptURL;
    if (typeof scriptURL === 'string') {
      const match = scriptURL.match(/^https?:\/\/([^:/]+)/);
      if (match && match[1] && match[1] !== 'localhost' && match[1] !== '127.0.0.1') {
        return `http://${match[1]}:4000`;
      }
    }
  } catch {}

  // 2. In Expo Go, dynamically detect development machine IP from Metro bundler hostUri
  try {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants as any).expoGoConfig?.debuggerHost ||
      (Constants as any).manifest?.debuggerHost ||
      (Constants as any).manifest2?.extra?.expoClient?.hostUri ||
      (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;

    if (hostUri && typeof hostUri === 'string') {
      const hostIp = hostUri.split(':')[0];
      if (hostIp && hostIp !== 'localhost' && hostIp !== '127.0.0.1') {
        return `http://${hostIp}:4000`;
      }
    }
  } catch {}

  // 3. Fall back to environment variable
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL;
  }

  // 4. Android emulator loopback alias (only inside emulator)
  if (Platform.OS === 'android') {
    return 'http://10.0.2.2:4000';
  }
  return 'http://localhost:4000';
}

export const API_BASE_URL = getDefaultApiUrl();

export interface ApiError {
  statusCode: number;
  message: string;
  error?: string;
}

class ApiClient {
  private baseUrl = API_BASE_URL;
  private isRefreshing = false;
  private refreshSubscribers: Array<(token: string | null) => void> = [];

  setBaseUrl(url: string) {
    this.baseUrl = url;
  }

  getBaseUrl(): string {
    if (this.baseUrl && this.baseUrl !== 'http://localhost:4000') {
      return this.baseUrl;
    }
    const dynamic = getDefaultApiUrl();
    if (dynamic) this.baseUrl = dynamic;
    return this.baseUrl;
  }

  private onTokenRefreshed(token: string | null) {
    this.refreshSubscribers.forEach((cb) => cb(token));
    this.refreshSubscribers = [];
  }

  private addRefreshSubscriber(cb: (token: string | null) => void) {
    this.refreshSubscribers.push(cb);
  }

  async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const baseUrl = this.getBaseUrl();
    const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

    // Release builds must never send credentials over cleartext HTTP (development builds may use LAN http).
    if (!__DEV__ && !url.startsWith('https://')) {
      throw {
        statusCode: 0,
        message: 'Insecure API endpoint blocked. This build requires an https:// server URL.',
        error: 'InsecureTransport'
      } as ApiError;
    }
    const token = await authStorage.getToken();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...((options.headers as Record<string, string>) || {})
    };

    if (token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    const controller = new AbortController();
    // 60s timeout for mobile requests allowing cloud DB transactions to complete
    const timeoutId = setTimeout(() => controller.abort(), 60000);

    try {
      console.log(`[ApiClient] -> ${options.method || 'GET'} ${url}`);
      response = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || controller.signal
      });
      console.log(`[ApiClient] <- ${options.method || 'GET'} ${url} status: ${response.status}`);
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.warn(`[ApiClient] Error on ${options.method || 'GET'} ${url}:`, err?.message || err);
      const isTimeout =
        controller.signal.aborted ||
        err?.name === 'AbortError' ||
        err?.message?.toLowerCase().includes('abort') ||
        err?.message?.toLowerCase().includes('timeout');

      throw {
        statusCode: 0,
        message: isTimeout
          ? 'Network request timed out. The server is taking longer than expected. Please try again.'
          : 'Network connection failed. Please verify your device is connected to the same Wi-Fi as the server.',
        error: err?.message || 'NetworkError'
      } as ApiError;
    }
    clearTimeout(timeoutId);

    // Single-flight refresh token interceptor
    if (response.status === 401 && token && !path.includes('/auth/login') && !path.includes('/auth/refresh')) {
      if (!this.isRefreshing) {
        this.isRefreshing = true;
        try {
          const refreshed = await this.refreshSession();
          await authStorage.saveToken(refreshed.token);
          if (refreshed.refreshToken) await authStorage.saveRefreshToken(refreshed.refreshToken);
          this.onTokenRefreshed(refreshed.token);
        } catch (refreshErr) {
          await authStorage.clearAll();
          this.onTokenRefreshed(null);
          throw {
            statusCode: 401,
            message: 'Session expired. Please sign in again.',
            error: 'SessionExpired'
          } as ApiError;
        } finally {
          this.isRefreshing = false;
        }

        // Retry initial request with new token
        const freshToken = await authStorage.getToken();
        headers['Authorization'] = `Bearer ${freshToken}`;
        return this.request<T>(path, { ...options, headers });
      } else {
        // Wait for active refresh operation to conclude
        return new Promise((resolve, reject) => {
          this.addRefreshSubscriber(async (newToken) => {
            if (!newToken) {
              return reject({
                statusCode: 401,
                message: 'Session expired. Please sign in again.',
                error: 'SessionExpired'
              } as ApiError);
            }
            try {
              headers['Authorization'] = `Bearer ${newToken}`;
              const retryRes = await this.request<T>(path, { ...options, headers });
              resolve(retryRes);
            } catch (retryErr) {
              reject(retryErr);
            }
          });
        });
      }
    }

    const contentType = response.headers.get('content-type') || '';
    let data: any = null;
    if (contentType.includes('application/json')) {
      data = await response.json();
    } else {
      data = await response.text();
    }

    if (!response.ok) {
      const message =
        data?.error?.message ||
        data?.message ||
        (typeof data === 'string' ? data : 'An unexpected error occurred.');
      throw {
        statusCode: response.status,
        message: Array.isArray(message) ? message.join(', ') : message,
        error: data?.error?.error || data?.error || response.statusText
      } as ApiError;
    }

    return data as T;
  }

  // Auth Endpoints
  async login(dto: LoginDto): Promise<AuthResponseDto> {
    return this.request<AuthResponseDto>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(dto)
    });
  }

  async register(dto: RegisterDto): Promise<AuthResponseDto> {
    return this.request<AuthResponseDto>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(dto)
    });
  }

  /** Asks the server to email a password reset link. Always succeeds from the caller's view so account existence is not revealed. */
  async requestPasswordReset(email: string): Promise<{ success: boolean; message?: string }> {
    return this.request<{ success: boolean; message?: string }>('/api/v1/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim() })
    });
  }

  /** Exchanges the stored single-use refresh token for a new token pair (rotation). */
  async refreshSession(): Promise<AuthResponseDto> {
    const refreshToken = await authStorage.getRefreshToken();
    if (!refreshToken) {
      throw { statusCode: 401, message: 'No refresh token available.', error: 'SessionExpired' } as ApiError;
    }
    return this.request<AuthResponseDto>('/api/v1/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken })
    });
  }

  /** Revokes every session of this account on the server. */
  async logout(): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>('/api/v1/auth/logout', { method: 'POST' });
  }

  async getMe(): Promise<UserProfile> {
    return this.request<UserProfile>('/api/v1/me');
  }

  async registerDevice(dto: RegisterDeviceDto): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>('/api/v1/auth/devices', {
      method: 'POST',
      body: JSON.stringify(dto)
    });
  }

  async unregisterDevice(deviceToken: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(`/api/v1/auth/devices/${encodeURIComponent(deviceToken)}`, {
      method: 'DELETE'
    });
  }

  // Public Fleet
  async getVehicles(): Promise<any[]> {
    return this.request<any[]>('/api/v1/vehicles');
  }

  // Customer Bookings
  async createBookingRequest(dto: any, idempotencyKey?: string): Promise<any> {
    const headers: Record<string, string> = {};
    if (idempotencyKey) {
      headers['idempotency-key'] = idempotencyKey;
    }
    return this.request<any>('/api/v1/booking-requests', {
      method: 'POST',
      headers,
      body: JSON.stringify(dto)
    });
  }

  /** The optional services a booking can add (Windsor Suite, meet and greet, ...), with prices before VAT. */
  async getServiceOptions(airport?: string, serviceType?: string): Promise<any[]> {
    const qs = new URLSearchParams();
    if (airport) qs.set('airport', airport);
    if (serviceType) qs.set('serviceType', serviceType);
    return this.request<any[]>(`/api/v1/places/services${qs.toString() ? `?${qs.toString()}` : ''}`);
  }

  /** Every UK airport with its terminals and arrivals / departures points. */
  async getAirports(): Promise<any[]> {
    return this.request<any[]>('/api/v1/airports');
  }

  /** Address suggestions (UK) as the user types. */
  async placesAutocomplete(q: string, session: string): Promise<{ suggestions: Array<{ placeId: string; description: string }> }> {
    return this.request<any>(`/api/v1/places/autocomplete?q=${encodeURIComponent(q)}&session=${encodeURIComponent(session)}`);
  }

  /** The fare for a journey (by miles, both ways, or by hours), with VAT on its own line. */
  async quoteFare(body: any): Promise<any> {
    return this.request<any>('/api/v1/places/quote', { method: 'POST', body: JSON.stringify(body) });
  }

  /** Charges added after a trip (waiting, parking, tolls, extra time or miles) and what is still to pay. */
  async getBookingCharges(reference: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/bookings/${encodeURIComponent(reference)}/charges`);
  }

  /** How the customer will pay after booking: card now, an emailed link, cash, or later. Marks nothing paid. */
  async choosePayment(token: string, choice: 'card' | 'link' | 'cash' | 'later'): Promise<{ choice: string; message: string }> {
    return this.request<any>(`/api/v1/pay/links/${encodeURIComponent(token)}/choose`, { method: 'POST', body: JSON.stringify({ choice }) });
  }

  /** A payment link for what is still unpaid on the customer's booking. */
  async payBookingCharges(reference: string): Promise<{ token: string; url: string; amountPence: number }> {
    return this.request<any>(`/api/v1/customer/bookings/${encodeURIComponent(reference)}/charges/pay`, { method: 'POST', body: JSON.stringify({}) });
  }

  /** The customer's own VAT invoices and receipts. */
  async getCustomerInvoices(): Promise<any[]> {
    return this.request<any[]>('/api/v1/finance/invoices');
  }

  /** Payments (with receipt numbers) and refunds on one of the customer's bookings. */
  async getCustomerBookingPayments(reference: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/bookings/${encodeURIComponent(reference)}/payments`);
  }

  /** Add a vehicle to the customer's own booking (preview shows the extra fare without adding it). */
  async addCustomerVehicle(reference: string, body: Record<string, unknown>): Promise<any> {
    return this.request<any>(`/api/v1/customer/bookings/${encodeURIComponent(reference)}/vehicles`, { method: 'POST', body: JSON.stringify(body) });
  }

  async getCustomerBookings(): Promise<any[]> {
    return this.request<any[]>('/api/v1/customer/bookings');
  }

  async getCustomerBooking(reference: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/bookings/${encodeURIComponent(reference)}`);
  }

  // Customer Quotes
  async getCustomerQuote(quoteId: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/quotes/${encodeURIComponent(quoteId)}`);
  }

  async acceptCustomerQuote(quoteId: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/quotes/${encodeURIComponent(quoteId)}/accept`, {
      method: 'POST',
      body: JSON.stringify({ termsAccepted: true })
    });
  }

  async declineCustomerQuote(quoteId: string, reason?: string): Promise<any> {
    return this.request<any>(`/api/v1/customer/quotes/${encodeURIComponent(quoteId)}/decline`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  }

  // Customer Change & Cancellation Requests
  async createChangeRequest(dto: { bookingId: string; requestType: string; details: string }): Promise<any> {
    return this.request<any>('/api/v1/requests/change', {
      method: 'POST',
      body: JSON.stringify(dto)
    });
  }

  async createCancellationRequest(dto: { bookingId: string; reason: string }): Promise<any> {
    return this.request<any>('/api/v1/requests/cancellation', {
      method: 'POST',
      body: JSON.stringify(dto)
    });
  }

  // Booking Messages (Customer / Concierge)
  async getBookingMessages(bookingId: string): Promise<any[]> {
    return this.request<any[]>(`/api/v1/messages/booking/${encodeURIComponent(bookingId)}`);
  }

  async sendBookingMessage(bookingId: string, message: string): Promise<any> {
    return this.request<any>(`/api/v1/messages/booking/${encodeURIComponent(bookingId)}`, {
      method: 'POST',
      body: JSON.stringify({ message, visibility: 'customer' })
    });
  }

  // Guest Booking Claim
  async requestBookingClaim(reference: string): Promise<any> {
    return this.request<any>('/api/v1/customer/claims/request', {
      method: 'POST',
      body: JSON.stringify({ publicReference: reference })
    });
  }

  async verifyBookingClaim(reference: string, token: string): Promise<any> {
    return this.request<any>('/api/v1/customer/claims/verify', {
      method: 'POST',
      body: JSON.stringify({ publicReference: reference, token })
    });
  }

  // Event and multi-vehicle bookings
  async createEventBooking(payload: any): Promise<{ reference: string; bookingId: string; message: string }> {
    return this.request<any>('/api/v1/comprehensive-bookings', { method: 'POST', body: JSON.stringify(payload) });
  }

  async getEventBooking(referenceOrId: string): Promise<any> {
    return this.request<any>(`/api/v1/comprehensive-bookings/${encodeURIComponent(referenceOrId)}`);
  }

  async acceptEventItinerary(bookingId: string, expectedRevisionNumber: number): Promise<any> {
    return this.request<any>(`/api/v1/comprehensive-bookings/${bookingId}/accept`, { method: 'POST', body: JSON.stringify({ expectedRevisionNumber }) });
  }

  async requestEventChange(bookingId: string, baseRevisionId: string, text: string): Promise<any> {
    return this.request<any>(`/api/v1/comprehensive-bookings/${bookingId}/variations`, {
      method: 'POST',
      body: JSON.stringify({ baseRevisionId, customerReason: text, diffSummary: { note: text } })
    });
  }

  async cancelEventJourneys(bookingId: string, cancelledJobIds: string[], reason: string): Promise<any> {
    return this.request<any>(`/api/v1/comprehensive-bookings/${bookingId}/cancel-partial`, { method: 'POST', body: JSON.stringify({ cancelledJobIds, reason }) });
  }

  // Own account
  async updateMyProfile(dto: { fullName?: string; phone?: string }): Promise<UserProfile> {
    return this.request<UserProfile>('/api/v1/me/profile', { method: 'PATCH', body: JSON.stringify(dto) });
  }

  async changeMyPassword(currentPassword: string, newPassword: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>('/api/v1/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
  }

  async exportMyData(): Promise<any> {
    return this.request<any>('/api/v1/me/export');
  }

  async getMyClosureRequest(): Promise<{ id: string; status: string } | null> {
    return this.request<any>('/api/v1/me/deletion-request');
  }

  async requestAccountClosure(reason?: string): Promise<any> {
    return this.request<any>('/api/v1/me/deletion-request', { method: 'POST', body: JSON.stringify({ reason }) });
  }

  async withdrawAccountClosure(): Promise<any> {
    return this.request<any>('/api/v1/me/deletion-request', { method: 'DELETE' });
  }

  // Notifications
  async getNotifications(limit = 50): Promise<{ notifications: any[]; unreadCount: number }> {
    return this.request<{ notifications: any[]; unreadCount: number }>(`/api/v1/notifications?limit=${limit}`);
  }

  async markNotificationAsRead(id: string): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH'
    });
  }

  async getNotificationPreferences(): Promise<{ pushEnabled: boolean; registeredDevices: number }> {
    return this.request('/api/v1/notifications/preferences');
  }

  async setNotificationPreferences(pushEnabled: boolean): Promise<{ pushEnabled: boolean; registeredDevices: number }> {
    return this.request('/api/v1/notifications/preferences', { method: 'PUT', body: JSON.stringify({ pushEnabled }) });
  }

  async sendTestNotification(): Promise<{ sent: boolean; pushEnabled: boolean; registeredDevices: number }> {
    return this.request('/api/v1/notifications/test', { method: 'POST' });
  }

  async markAllNotificationsAsRead(): Promise<{ success: boolean }> {
    return this.request<{ success: boolean }>('/api/v1/notifications/mark-all-read', {
      method: 'POST'
    });
  }
}

export const api = new ApiClient();
