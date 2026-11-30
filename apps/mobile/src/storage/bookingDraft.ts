import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const BOOKING_DRAFT_KEY = 'cc_booking_draft_v2';
const memoryDraft = new Map<string, string>();

async function isSecureStoreAvailable(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    return await SecureStore.isAvailableAsync();
  } catch {
    return false;
  }
}

/** The airport point chosen for an airport pickup (arrivals) or drop-off (departures). */
export interface DraftAirportPoint {
  pointId: string;
  airportCode: string;
  airportName: string;
  terminalName: string;
  pointName: string;
  address: string;
  placeId?: string | null;
}

export interface BookingDraftState {
  serviceType: 'point-to-point' | 'airport-pickup' | 'airport-dropoff' | 'hourly-hire';
  vehicleSlug: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupDate: string; // YYYY-MM-DD
  pickupTime: string; // HH:mm
  hourlyHours: number;
  airportPoint: DraftAirportPoint | null;
  /** Codes of the optional services chosen (for example windsor_suite). */
  services: string[];
  /** How many of a service (for example porters), by service code. */
  serviceQuantities: Record<string, number>;
  /** The passenger travels back too: full per-mile rate both ways. */
  returnJourney: boolean;
  returnAddress: string;
  returnDate: string; // YYYY-MM-DD
  returnTime: string; // HH:mm
  passengers: number;
  largeSuitcases: number;
  cabinBags: number;
  specialBaggageNotes: string;
  bookerName: string;
  bookerEmail: string;
  bookerPhone: string;
  isPassengerBooker: boolean;
  passengerName: string;
  passengerPhone: string;
  journeyNotes: string;
  termsAccepted: boolean;
  // Airport arrival specific
  arrivalAirport: string;
  flightNumber: string;
  airline: string;
  terminal: string;
  flightDate: string;
  scheduledFlightArrivalDateTime: string;
  requestedChauffeurPickupDateTime: string;
  meetAndGreetRequested: boolean;
  airportParkingRequested: boolean;
  childSeats: number;
  signboardName: string;
  // Airport departure specific
  departureAirport: string;
  scheduledFlightDepartureDateTime: string;
  desiredAirportArrivalDateTime: string;
  lastSavedAt?: string;
}

export const initialBookingDraft: BookingDraftState = {
  serviceType: 'point-to-point',
  vehicleSlug: 'mercedes-benz-s-class-580-e',
  pickupAddress: '',
  dropoffAddress: '',
  pickupDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
  pickupTime: '10:00',
  hourlyHours: 3,
  airportPoint: null,
  services: [],
  serviceQuantities: {},
  returnJourney: false,
  returnAddress: '',
  returnDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
  returnTime: '14:00',
  passengers: 1,
  largeSuitcases: 1,
  cabinBags: 1,
  specialBaggageNotes: '',
  bookerName: '',
  bookerEmail: '',
  bookerPhone: '',
  isPassengerBooker: true,
  passengerName: '',
  passengerPhone: '',
  journeyNotes: '',
  termsAccepted: false,
  arrivalAirport: 'Heathrow (LHR)',
  flightNumber: '',
  airline: 'British Airways',
  terminal: 'Terminal 5',
  flightDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
  scheduledFlightArrivalDateTime: '',
  requestedChauffeurPickupDateTime: '',
  meetAndGreetRequested: false,
  airportParkingRequested: false,
  childSeats: 0,
  signboardName: '',
  departureAirport: 'Heathrow (LHR)',
  scheduledFlightDepartureDateTime: '',
  desiredAirportArrivalDateTime: ''
};

export const bookingDraftStorage = {
  async saveDraft(draft: BookingDraftState): Promise<void> {
    const payload = JSON.stringify({
      ...draft,
      lastSavedAt: new Date().toISOString()
    });

    if (await isSecureStoreAvailable()) {
      try {
        await SecureStore.setItemAsync(BOOKING_DRAFT_KEY, payload);
      } catch {}
    } else {
      memoryDraft.set(BOOKING_DRAFT_KEY, payload);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(BOOKING_DRAFT_KEY, payload);
      }
    }
  },

  async getDraft(): Promise<BookingDraftState | null> {
    let payload: string | null = null;
    if (await isSecureStoreAvailable()) {
      try {
        payload = await SecureStore.getItemAsync(BOOKING_DRAFT_KEY);
      } catch {}
    } else {
      if (memoryDraft.has(BOOKING_DRAFT_KEY)) {
        payload = memoryDraft.get(BOOKING_DRAFT_KEY)!;
      } else if (typeof window !== 'undefined' && window.localStorage) {
        payload = window.localStorage.getItem(BOOKING_DRAFT_KEY);
      }
    }

    if (!payload) return null;
    try {
      return JSON.parse(payload);
    } catch {
      return null;
    }
  },

  async clearDraft(): Promise<void> {
    if (await isSecureStoreAvailable()) {
      try {
        await SecureStore.deleteItemAsync(BOOKING_DRAFT_KEY);
      } catch {}
    }
    memoryDraft.delete(BOOKING_DRAFT_KEY);
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(BOOKING_DRAFT_KEY);
    }
  }
};
