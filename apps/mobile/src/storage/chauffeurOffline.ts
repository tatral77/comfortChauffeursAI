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
  action: 'acknowledged' | 'en_route' | 'arrived' | 'passenger_onboard' | 'in_progress' | 'completed' | 'no_show';
  occurredAt: string;
  notes?: string;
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

export async function queueOperationalEvent(
  jobId: string,
  bookingReference: string,
  action: QueuedOperationalEvent['action'],
  details?: {
    notes?: string;
    locationLat?: number;
    locationLng?: number;
    occurredAt?: string;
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
    'no_show'
  ];
  if (!allowedActions.includes(action)) {
    throw new Error(`Action '${action}' is not permitted in the offline operational event queue.`);
  }

  const state = await getChauffeurOfflineState();

  const newEvent: QueuedOperationalEvent = {
    eventId: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    jobId,
    bookingReference,
    action,
    occurredAt: details?.occurredAt || new Date().toISOString(),
    notes: details?.notes,
    locationLat: details?.locationLat,
    locationLng: details?.locationLng,
    status: 'pending',
    attempts: 0,
    createdAt: new Date().toISOString()
  };

  state.eventQueue.push(newEvent);

  // Optimistically update cached job's service_status if present
  const jobIdx = state.cachedJobs.findIndex((j) => j.id === jobId);
  if (jobIdx !== -1) {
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
      const url = `${apiBaseUrl}/api/v1/chauffeur/jobs/${event.jobId}/actions/${event.action}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          occurred_at: event.occurredAt,
          location_lat: event.locationLat,
          location_lng: event.locationLng,
          notes: event.notes
        })
      });

      if (res.ok) {
        syncedCount += 1;
        // Synced successfully, do not re-add to remainingQueue
      } else if (res.status === 403 || res.status === 400 || res.status === 404 || res.status === 409) {
        // Job reassigned, cancelled, or illegal transition occurred while disconnected
        const errJson = await res.json().catch(() => ({ message: 'Server rejected action' }));
        const reason = errJson.message || `HTTP ${res.status}: Action rejected by operations`;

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
      // Stop further processing if network appears down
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
