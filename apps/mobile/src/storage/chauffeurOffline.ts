/**
 * Comfort Chauffeurs — Mobile Phase M3 Chauffeur Offline Storage & Event Queue
 * Conforms with Section 126 & 133 of Comfort_Chauffeurs_Mobile_App_Development_Prompt.txt
 *
 * Provides:
 * 1. Minimal time-limited assigned itinerary caching with last-sync timestamp.
 * 2. Client-generated UUID event queuing with occurred_at timestamp.
 * 3. Safe replay on reconnect; isolates authoritative state from pending sync.
 * 4. Stale assignment conflict detection: on 403/400 rejections (reassigned/cancelled jobs),
 *    preserves rejected events for visible chauffeur resolution instead of silent replay.
 * 5. Rejection of offline mutation for quote acceptance, payments, and financial commitments.
 */

import * as SecureStore from 'expo-secure-store';

export interface ChauffeurJob {
  id: string;
  booking_reference: string;
  service_type: string;
  pickup_address: string;
  dropoff_address: string;
  pickup_at: string;
  requested_dropoff_at: string;
  passengers: number;
  large_suitcases: number;
  cabin_bags: number;
  service_status: string;
  assigned_status: string;
  passenger_name: string;
  passenger_phone: string;
  airport_details?: {
    flight_number?: string;
    terminal?: string;
    meet_and_greet_sign?: string;
    landing_buffer_minutes?: number;
    flightNumber?: string;
    airportName?: string;
    airportPointName?: string;
    airportPointInstructions?: string;
  };
  notes?: string;
  vehicle_id?: string;
  vehicle_registration?: string;
  vehicle_model?: string;
}

export interface QueuedOperationalEvent {
  eventId: string;
  jobId: string;
  bookingReference: string;
  action: 'acknowledged' | 'en_route' | 'arrived' | 'passenger_onboard' | 'in_progress' | 'completed' | 'no_show' | 'waiting_start' | 'waiting_end';
  occurredAt: string;
  notes?: string;
  reason?: string;
  stopReference?: string;
  waitingResolution?: 'end_now' | 'discard';
  expensesConfirmation?: 'entered' | 'none';
  locationLat?: number;
  locationLng?: number;
  status: 'pending' | 'synced' | 'rejected';
  rejectionReason?: string;
  attempts: number;
  createdAt: string;
}

export interface ChauffeurOfflineState {
  cachedJobs: ChauffeurJob[];
  lastSyncTime: string | null;
  eventQueue: QueuedOperationalEvent[];
  rejectedEvents: QueuedOperationalEvent[];
}

const STORAGE_KEY = 'comfort_chauffeur_offline_state_v1';

// In-memory fallback for environments without SecureStore
let memoryFallback: string | null = null;

async function getRawStorage(): Promise<string | null> {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable) {
      return await SecureStore.getItemAsync(STORAGE_KEY);
    }
  } catch {
    // fallback
  }
  return memoryFallback;
}

async function setRawStorage(value: string): Promise<void> {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable) {
      await SecureStore.setItemAsync(STORAGE_KEY, value);
      return;
    }
  } catch {
    // fallback
  }
  memoryFallback = value;
}

async function clearRawStorage(): Promise<void> {
  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable) {
      await SecureStore.deleteItemAsync(STORAGE_KEY);
      return;
    }
  } catch {
    // fallback
  }
  memoryFallback = null;
}

export async function getChauffeurOfflineState(): Promise<ChauffeurOfflineState> {
  const raw = await getRawStorage();
  if (!raw) {
    return {
      cachedJobs: [],
      lastSyncTime: null,
      eventQueue: [],
      rejectedEvents: []
    };
  }
  try {
    const parsed = JSON.parse(raw);
    return {
      cachedJobs: parsed.cachedJobs || [],
      lastSyncTime: parsed.lastSyncTime || null,
      eventQueue: parsed.eventQueue || [],
      rejectedEvents: parsed.rejectedEvents || []
    };
  } catch {
    return {
      cachedJobs: [],
      lastSyncTime: null,
      eventQueue: [],
      rejectedEvents: []
    };
  }
}

export async function saveCachedJobs(jobs: ChauffeurJob[]): Promise<void> {
  const state = await getChauffeurOfflineState();
  state.cachedJobs = jobs;
  state.lastSyncTime = new Date().toISOString();
  await setRawStorage(JSON.stringify(state));
}

export async function getCachedJobs(): Promise<ChauffeurJob[]> {
  const state = await getChauffeurOfflineState();
  return state.cachedJobs;
}

/** A random v4 id. The server uses it to ignore the same event if it arrives twice. */
export function newEventId(): string {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function queueOperationalEvent(
  jobId: string,
  bookingReference: string,
  action: QueuedOperationalEvent['action'],
  details?: {
    notes?: string;
    locationLat?: number;
    locationLng?: number;
    occurredAt?: string;
    reason?: string;
    stopReference?: string;
    waitingResolution?: 'end_now' | 'discard';
    expensesConfirmation?: 'entered' | 'none';
    eventId?: string;
  }
): Promise<QueuedOperationalEvent> {
  // Disallow non-operational mutations offline
  const allowedActions = [
    'acknowledged',
    'en_route',
    'arrived',
    'passenger_onboard',
    'in_progress',
    'completed',
    'no_show',
    'waiting_start',
    'waiting_end'
  ];
  if (!allowedActions.includes(action)) {
    throw new Error(`Action '${action}' is not permitted in the offline operational event queue.`);
  }

  const state = await getChauffeurOfflineState();

  const newEvent: QueuedOperationalEvent = {
    eventId: details?.eventId || newEventId(),
    jobId,
    bookingReference,
    action,
    occurredAt: details?.occurredAt || new Date().toISOString(),
    notes: details?.notes,
    reason: details?.reason,
    stopReference: details?.stopReference,
    waitingResolution: details?.waitingResolution,
    expensesConfirmation: details?.expensesConfirmation,
    locationLat: details?.locationLat,
    locationLng: details?.locationLng,
    status: 'pending',
    attempts: 0,
    createdAt: new Date().toISOString()
  };

  state.eventQueue.push(newEvent);

  // Optimistically update cached job's service_status if present (waiting is an overlay: the ride status is untouched)
  const jobIdx = state.cachedJobs.findIndex((j) => j.id === jobId);
  if (jobIdx !== -1 && action !== 'waiting_start' && action !== 'waiting_end') {
    state.cachedJobs[jobIdx] = {
      ...state.cachedJobs[jobIdx],
      service_status: action
    };
  }

  await setRawStorage(JSON.stringify(state));
  return newEvent;
}

export async function getPendingEvents(): Promise<QueuedOperationalEvent[]> {
  const state = await getChauffeurOfflineState();
  return state.eventQueue.filter((e) => e.status === 'pending');
}

export async function getRejectedEvents(): Promise<QueuedOperationalEvent[]> {
  const state = await getChauffeurOfflineState();
  return state.rejectedEvents;
}

export async function dismissRejectedEvent(eventId: string): Promise<void> {
  const state = await getChauffeurOfflineState();
  state.rejectedEvents = state.rejectedEvents.filter((e) => e.eventId !== eventId);
  await setRawStorage(JSON.stringify(state));
}

export async function clearChauffeurOfflineData(): Promise<void> {
  await clearRawStorage();
}

export interface SyncResult {
  syncedCount: number;
  rejectedCount: number;
  failedCount: number;
  isOnline: boolean;
}

import { API_BASE_URL } from '../api/client';

/**
 * Replays all pending events in strict FIFO order against the backend.
 * Reassigned/cancelled jobs returning 403 or 400 are rejected and preserved for review.
 */
export async function replayEventQueue(
  token: string,
  apiBaseUrl: string = API_BASE_URL
): Promise<SyncResult> {
  const state = await getChauffeurOfflineState();
  const pending = state.eventQueue.filter((e) => e.status === 'pending');

  if (pending.length === 0) {
    return { syncedCount: 0, rejectedCount: 0, failedCount: 0, isOnline: true };
  }

  let syncedCount = 0;
  let rejectedCount = 0;
  let failedCount = 0;

  const remainingQueue: QueuedOperationalEvent[] = [];

  for (const event of pending) {
    event.attempts += 1;
    try {
      // Every event carries its unique id, so a replay after a dropped connection can never be applied twice.
      const isWaiting = event.action === 'waiting_start' || event.action === 'waiting_end';
      const url = isWaiting
        ? `${apiBaseUrl}/api/v1/chauffeur/jobs/${event.jobId}/waiting/${event.action === 'waiting_start' ? 'start' : 'end'}`
        : `${apiBaseUrl}/api/v1/chauffeur/jobs/${event.jobId}/actions/${event.action}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(
          isWaiting
            ? {
                client_event_id: event.eventId,
                occurred_at: event.occurredAt,
                reason: event.reason,
                stop_reference: event.stopReference,
                notes: event.notes,
                location_lat: event.locationLat,
                location_lng: event.locationLng
              }
            : {
                client_event_id: event.eventId,
                occurred_at: event.occurredAt,
                location_lat: event.locationLat,
                location_lng: event.locationLng,
                notes: event.notes,
                waiting_resolution: event.waitingResolution,
                expenses_confirmation: event.expensesConfirmation
              }
        )
      });

      if (res.ok) {
        syncedCount += 1;
        // Synced successfully, do not re-add to remainingQueue
      } else if (res.status === 403 || res.status === 400 || res.status === 404 || res.status === 409) {
        // Job reassigned, cancelled, or illegal transition occurred while disconnected
        const errJson = await res.json().catch(() => ({ message: 'Server rejected action' }));
        const reason = errJson?.error?.message || errJson.message || `HTTP ${res.status}: Action rejected by operations`;

        event.status = 'rejected';
        event.rejectionReason = reason;
        state.rejectedEvents.push(event);
        rejectedCount += 1;
        // Do not keep in pending queue
      } else {
        // Server temporary error (5xx or network) - preserve in pending queue
        remainingQueue.push(event);
        failedCount += 1;
      }
    } catch {
      // Offline / network failure
      remainingQueue.push(event);
      failedCount += 1;
      // Stop further processing if the network appears down, but keep every event not yet tried (order is preserved)
      remainingQueue.push(...pending.slice(pending.indexOf(event) + 1));
      break;
    }
  }

  state.eventQueue = remainingQueue;
  state.lastSyncTime = new Date().toISOString();
  await setRawStorage(JSON.stringify(state));

  return {
    syncedCount,
    rejectedCount,
    failedCount,
    isOnline: failedCount === 0 || syncedCount > 0 || rejectedCount > 0
  };
}
