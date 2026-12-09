'use client';

import Image from 'next/image';
import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Briefcase,
  Plane,
  CheckCircle,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Info
} from 'lucide-react';
import {
  Vehicle,
  ServiceType,
  SERVICE_TYPES,
  CreateBookingRequestDto,
  BookingResponseDto,
  HOURLY_HIRE_MINIMUM_HOURS
} from '@comfort-chauffeurs/contracts';
import { FormField } from './FormField';
import AddressInput from './AddressInput';
import VehiclePhoto from './VehiclePhoto';
import FareEstimate, { LaterChargesNotice, ServicesSummary, money } from './FareEstimate';
import AirportSelect, { AirportPick } from './AirportSelect';
import { londonLocalToIso } from '@/lib/staffApi';
import { ErrorSummary } from './ErrorSummary';
import { submitBookingRequest } from '../lib/api';
import { track } from '@/lib/analytics';
import { getStoredUser } from '../lib/auth';
import CountInput from './CountInput';
import { DateTimeInput } from '@/components/DateTimeInput';

interface BookingWizardProps {
  vehicles: Vehicle[];
}

const DRAFT_KEY = 'cc_booking_draft';

export const BookingWizard: React.FC<BookingWizardProps> = ({ vehicles }) => {
  const searchParams = useSearchParams();
  const preselectedVehicle = searchParams.get('vehicle');

  const [step, setStep] = useState(1);
  // Furthest step the customer has reached: earlier steps (and ones already visited) can be jumped to from the step bar.
  const [maxStep, setMaxStep] = useState(1);
  useEffect(() => { setMaxStep((m) => Math.max(m, step)); track('booking-step', { step }); }, [step]);
  const wizardRef = useRef<HTMLDivElement>(null);
  // After a step changes, glide to the top of the booking form (not the top of the whole page) once the new step has been drawn.
  const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const scrollAnim = useRef<number | null>(null);
  // An even, eased glide to the top of the booking form. Any wheel, touch or key press by the customer stops it at once.
  const glideTo = (target: number) => {
    if (scrollAnim.current) cancelAnimationFrame(scrollAnim.current);
    const from = window.scrollY;
    const dist = target - from;
    if (reducedMotion() || Math.abs(dist) < 4) { window.scrollTo(0, target); return; }
    const ms = Math.min(650, 280 + Math.abs(dist) * 0.12);
    const t0 = performance.now();
    const stop = () => { if (scrollAnim.current) cancelAnimationFrame(scrollAnim.current); scrollAnim.current = null; };
    ['wheel', 'touchstart', 'keydown'].forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      window.scrollTo(0, from + dist * eased);
      scrollAnim.current = p < 1 ? requestAnimationFrame(tick) : null;
    };
    scrollAnim.current = requestAnimationFrame(tick);
  };
  const scrollToWizard = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = wizardRef.current;
        if (!el) return;
        glideTo(Math.max(0, el.getBoundingClientRect().top + window.scrollY - 90));
      })
    );
  };
  // The current step fades out, the next one is drawn, and the page glides to it; the new step then fades in (see .booking-form in globals.css).
  const [leaving, setLeaving] = useState(false);
  const changeStep = (apply: () => void) => {
    if (reducedMotion()) { apply(); scrollToWizard(); return; }
    setLeaving(true);
    window.setTimeout(() => { apply(); setLeaving(false); scrollToWizard(); }, 140);
  };
  const goToStep = (n: number) => {
    if (n === step || n > maxStep) return;
    setErrors([]);
    changeStep(() => setStep(n));
  };
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submissionResult, setSubmissionResult] = useState<BookingResponseDto | null>(null);
  // The payment step: how the customer says they will pay. It is recorded as soon as the request is made; nothing is charged by choosing.
  const [payChoice, setPayChoice] = useState<'card' | 'link' | 'cash' | 'later'>('card');
  const [payOutcome, setPayOutcome] = useState<string>('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const draftReady = useRef(false);
  // A guest sets a password with the booking; that creates their portal account. Never kept in the saved draft.
  const [signedIn, setSignedIn] = useState(true);
  const [createAccount, setCreateAccount] = useState(false);
  // Google place ids of the addresses picked from the suggestions, used to measure the driving distance.
  const [pickupPlaceId, setPickupPlaceId] = useState<string | undefined>();
  const [dropoffPlaceId, setDropoffPlaceId] = useState<string | undefined>();
  // The return leg ends at the pickup unless the customer changes it; once they do, it stops following the pickup.
  const [returnPlaceId, setReturnPlaceId] = useState<string | undefined>();
  const [returnTouched, setReturnTouched] = useState(false);
  // The optional services on offer (Windsor Suite, meet and greet, ...), with prices before VAT.
  const [serviceOptions, setServiceOptions] = useState<any[]>([]);
  // The airport point chosen for an airport pickup (arrivals) or drop-off (departures). It becomes that end of the journey.
  const [airportPoint, setAirportPoint] = useState<AirportPick | null>(null);
  const [guestPassword, setGuestPassword] = useState('');
  const [guestPassword2, setGuestPassword2] = useState('');
  useEffect(() => { setSignedIn(!!getStoredUser()); }, []);
  const prefillRef = useRef<any>(undefined);

  // Form State
  const [formData, setFormData] = useState<CreateBookingRequestDto>({
    vehicleSlug: preselectedVehicle || vehicles[0]?.slug || 'mercedes-benz-s-class-580-e',
    serviceType: SERVICE_TYPES.POINT_TO_POINT,
    pickupAddress: '',
    dropoffAddress: '',
    pickupDateTime: '',
    requestedDropoffDateTime: '',
    passengers: 1,
    largeSuitcases: 0,
    cabinBags: 1,
    specialBaggageNotes: '',
    bookerName: '',
    bookerEmail: '',
    bookerPhone: '',
    smsUpdates: true,
    whatsappUpdates: false,
    isPassengerBooker: true,
    passengerName: '',
    passengerPhone: '',
    journeyNotes: '',
    hourlyHours: HOURLY_HIRE_MINIMUM_HOURS,
    termsAccepted: false,
    arrivalAirport: 'LHR',
    departureAirport: 'LHR',
    terminal: '',
    flightNumber: '',
    airline: '',
    flightDate: '',
    scheduledFlightArrivalDateTime: '',
    requestedChauffeurPickupDateTime: '',
    meetAndGreetRequested: false,
    airportParkingRequested: false,
    childSeats: 0,
    services: [],
    serviceQuantities: {},
    returnJourney: false,
    returnAddress: '',
    returnDateTime: '',
    signboardName: '',
    scheduledFlightDepartureDateTime: '',
    desiredAirportArrivalDateTime: ''
  });

  // Set default initial dates (tomorrow morning)
  useEffect(() => {
    setIdempotencyKey(`cc-req-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`);

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);

    const later = new Date(tomorrow);
    later.setHours(later.getHours() + 2);

    const pad = (n: number) => String(n).padStart(2, '0');
    const toIsoLocal = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

    setFormData((prev) => ({
      ...prev,
      pickupDateTime: toIsoLocal(tomorrow),
      requestedDropoffDateTime: toIsoLocal(later),
      flightDate: tomorrow.toISOString().split('T')[0]
    }));

    // Hand-off from the home page quick-quote card (read once, then removed; never in the URL). The value is kept in a ref so
    // React's development double-run of this effect still sees it after the first run has removed it from storage.
    let prefilled = false;
    try {
      if (prefillRef.current === undefined) {
        const raw = sessionStorage.getItem('cc_quote_prefill');
        sessionStorage.removeItem('cc_quote_prefill');
        prefillRef.current = raw ? JSON.parse(raw) : null;
      }
      const q = prefillRef.current;
      if (q) {
        prefilled = true;
        const allowed = ['point-to-point', 'airport-pickup', 'airport-dropoff', 'hourly-hire'];
        const when = typeof q.pickupDateTime === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(q.pickupDateTime) ? q.pickupDateTime : null;
        const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : '');
        setFormData((prev) => {
          const next = { ...prev };
          if (allowed.includes(q.serviceType)) next.serviceType = q.serviceType;
          if (text(q.pickupAddress)) next.pickupAddress = text(q.pickupAddress);
          if (text(q.dropoffAddress)) next.dropoffAddress = text(q.dropoffAddress);
          if (when) {
            const start = new Date(when);
            const end = new Date(start);
            end.setHours(end.getHours() + (next.serviceType === 'hourly-hire' ? Number(prev.hourlyHours) || 3 : 2));
            next.pickupDateTime = when;
            next.requestedDropoffDateTime = toIsoLocal(end);
            next.flightDate = when.split('T')[0];
          }
          return next;
        });
      }
    } catch {
      /* ignore: the visitor just fills in the form */
    }

    // Unfinished booking from this browser tab (refresh or accidental back). Past dates are dropped so the defaults stay.
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      // Details just entered on the home page always win over an older unfinished booking.
      if (raw && !prefilled) {
        const d = JSON.parse(raw);
        if (d && typeof d.formData === 'object') {
          const saved = d.formData as Partial<CreateBookingRequestDto>;
          const stillFuture = (v?: string) => !!v && new Date(v).getTime() > Date.now();
          setFormData((prev) => {
            const next = { ...prev, ...saved, termsAccepted: false } as CreateBookingRequestDto;
            if (!stillFuture(saved.pickupDateTime)) {
              next.pickupDateTime = prev.pickupDateTime;
              next.requestedDropoffDateTime = prev.requestedDropoffDateTime;
              next.flightDate = prev.flightDate;
            }
            return next;
          });
          if (d.airportPoint && typeof d.airportPoint.pointId === 'string') setAirportPoint(d.airportPoint);
          if (Number.isInteger(d.step) && d.step >= 1 && d.step <= 3) setStep(d.step);
        }
      }
    } catch {
      /* ignore: no draft */
    }
    draftReady.current = true;
  }, []);

  // Point-to-point and hourly bookings have no drop-off time to enter: it is worked out from the pickup (a 2 hour estimate, or the hire duration).
  const derivesEnd = formData.serviceType === SERVICE_TYPES.POINT_TO_POINT || formData.serviceType === SERVICE_TYPES.HOURLY_HIRE || formData.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF;
  useEffect(() => {
    if (!derivesEnd || !formData.pickupDateTime) return;
    const start = new Date(formData.pickupDateTime);
    if (Number.isNaN(start.getTime())) return;
    const hours = formData.serviceType === SERVICE_TYPES.HOURLY_HIRE ? Math.max(Number(formData.hourlyHours) || 3, 1) : 2;
    const end = new Date(start.getTime() + hours * 3600000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const iso = `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
    setFormData((prev) => (prev.requestedDropoffDateTime === iso ? prev : { ...prev, requestedDropoffDateTime: iso }));
  }, [derivesEnd, formData.serviceType, formData.pickupDateTime, formData.hourlyHours]);

  // Keep the draft up to date while the visitor fills the form; it never leaves this tab.
  useEffect(() => {
    if (!draftReady.current) return;
    try {
      if (submissionResult) sessionStorage.removeItem(DRAFT_KEY);
      else sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ formData: { ...formData, termsAccepted: false }, step, airportPoint }));
    } catch {
      /* storage unavailable */
    }
  }, [formData, step, submissionResult, airportPoint]);

  // The number of passenger seats is set per vehicle in the fleet admin; a booking cannot exceed it.
  const selectedVehicle = vehicles.find((v) => v.slug === formData.vehicleSlug);
  const selectedVehicleSeats: number | null = selectedVehicle?.verifiedPassengerCapacity || null;
  // The fewest hours this vehicle can be hired for, as set in Admin > Pricing. Whole hours are entered, so a half hour rounds up.
  const minHireHours = Math.max(1, Math.ceil(Number(selectedVehicle?.publishedMinHours) || HOURLY_HIRE_MINIMUM_HOURS));
  // The most luggage this vehicle takes, as set in Admin > Fleet (no limit when none is set).
  const maxLarge: number | null = selectedVehicle?.maxLargeSuitcases ?? null;
  const maxCabin: number | null = selectedVehicle?.maxCabinBags ?? null;
  // Choosing a smaller vehicle brings the luggage counts down to what it takes.
  useEffect(() => {
    setFormData((prev) => {
      const large = maxLarge != null && Number(prev.largeSuitcases) > maxLarge ? maxLarge : prev.largeSuitcases;
      const cabin = maxCabin != null && Number(prev.cabinBags) > maxCabin ? maxCabin : prev.cabinBags;
      return large === prev.largeSuitcases && cabin === prev.cabinBags ? prev : { ...prev, largeSuitcases: large, cabinBags: cabin };
    });
  }, [maxLarge, maxCabin]);
  // If the minimum is raised (or another vehicle with a higher minimum is picked), the hours box never stays below it.
  useEffect(() => {
    setFormData((prev) => (Number(prev.hourlyHours) < minHireHours ? { ...prev, hourlyHours: minHireHours } : prev));
  }, [minHireHours]);
  const seatLimit = selectedVehicleSeats || 16;

  // The services on offer for this kind of booking and airport (the server lists the ones that have a price at the airport).
  const airportCodeForServices = airportPoint?.airportCode;
  useEffect(() => {
    const qs = new URLSearchParams({ serviceType: formData.serviceType });
    if (airportCodeForServices) qs.set('airport', airportCodeForServices);
    fetch(`/api/proxy/api/v1/places/services?${qs.toString()}`).then((r) => (r.ok ? r.json() : [])).then((l) => setServiceOptions(Array.isArray(l) ? l : [])).catch(() => setServiceOptions([]));
  }, [airportCodeForServices, formData.serviceType]);
  // A choice that no longer fits (the airport changed) is dropped.
  const availableServices = serviceOptions.filter((o: any) => (o.serviceTypes.length === 0 || o.serviceTypes.includes(formData.serviceType)) && (o.airportCodes.length === 0 || (!!airportPoint && o.airportCodes.includes(airportPoint.airportCode))));
  const availableKey = availableServices.map((o) => o.code).join(',');
  useEffect(() => {
    setFormData((prev) => {
      const keep = (prev.services || []).filter((c) => availableKey.split(',').includes(c));
      return keep.length === (prev.services || []).length ? prev : { ...prev, services: keep };
    });
  }, [availableKey]);
  const toggleService = (code: string, on: boolean) =>
    setFormData((prev) => ({ ...prev, services: on ? Array.from(new Set([...(prev.services || []), code])) : (prev.services || []).filter((c) => c !== code) }));
  const setServiceQuantity = (code: string, n: number) => setFormData((prev) => ({ ...prev, serviceQuantities: { ...(prev.serviceQuantities || {}), [code]: Math.max(1, n || 1) } }));
  const fareExtras = { childSeats: formData.childSeats || 0, services: formData.services || [], serviceQuantities: formData.serviceQuantities || {}, passengers: Number(formData.passengers) || 1, airportCode: airportPoint?.airportCode };
  // What each vehicle would cost for this journey (VAT included), shown on the vehicle cards. Worked out by the same endpoint as the fare below.
  const [vehiclePrices, setVehiclePrices] = useState<Record<string, number | null>>({});
  const [pricesBusy, setPricesBusy] = useState(false);
  const priceKey = JSON.stringify([formData.serviceType, formData.pickupAddress, pickupPlaceId, formData.dropoffAddress, dropoffPlaceId, formData.hourlyHours, !!formData.returnJourney, formData.returnAddress, returnPlaceId, formData.pickupDateTime, fareExtras, vehicles.map((v) => v.slug)]);
  useEffect(() => {
    if (step !== 2) return;
    const hourlyHire = formData.serviceType === 'hourly-hire';
    const ready = hourlyHire ? Number(formData.hourlyHours) > 0 : (formData.pickupAddress || '').trim().length > 4 && (formData.dropoffAddress || '').trim().length > 4;
    if (!ready) { setVehiclePrices({}); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setPricesBusy(true);
      const place = (text: string, id?: string) => (id ? { placeId: id } : { address: text });
      const back = !hourlyHire && !!formData.returnJourney;
      const results = await Promise.all(vehicles.map(async (v) => {
        try {
          const res = await fetch('/api/proxy/api/v1/places/quote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              vehicleSlug: v.slug,
              serviceType: formData.serviceType,
              hours: hourlyHire ? Math.max(Number(formData.hourlyHours) || 0, Math.ceil(Number(v.publishedMinHours) || 0)) : undefined,
              extras: fareExtras,
              pickupDateTime: londonLocalToIso(formData.pickupDateTime) || undefined,
              pickup: place(formData.pickupAddress || '', pickupPlaceId),
              dropoff: place(formData.dropoffAddress || '', dropoffPlaceId),
              returnJourney: back,
              returnTo: back && (formData.returnAddress || '').trim() ? place(formData.returnAddress || '', returnPlaceId) : undefined
            })
          });
          const data = await res.json().catch(() => ({}));
          return [v.slug, res.ok && data.available && data.totalPence > 0 ? (data.totalPence as number) : null] as const;
        } catch {
          return [v.slug, null] as const;
        }
      }));
      if (cancelled) return;
      setVehiclePrices(Object.fromEntries(results));
      setPricesBusy(false);
    }, 500);
    return () => { cancelled = true; clearTimeout(t); setPricesBusy(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, priceKey]);
  const isAirportPickup = formData.serviceType === SERVICE_TYPES.AIRPORT_PICKUP;
  const isAirportDropoff = formData.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF;

  const pickAirport = (pick: AirportPick | null) => {
    setAirportPoint(pick);
    if (isAirportPickup) {
      setFormData((prev) => ({ ...prev, pickupAddress: pick ? pick.address : '', arrivalAirport: pick ? pick.airportCode : prev.arrivalAirport, terminal: pick ? pick.terminalName : '', ...(prev.returnJourney && !returnTouched ? { returnAddress: pick ? pick.address : '' } : {}) }));
      setPickupPlaceId(pick?.placeId || undefined);
    } else if (isAirportDropoff) {
      setFormData((prev) => ({ ...prev, dropoffAddress: pick ? pick.address : '', departureAirport: pick ? pick.airportCode : prev.departureAirport, terminal: pick ? pick.terminalName : '' }));
      setDropoffPlaceId(pick?.placeId || undefined);
    }
  };

  // Changing the kind of journey drops an airport point that no longer fits, and the address it filled in.
  const lastService = useRef(formData.serviceType);
  useEffect(() => {
    if (lastService.current === formData.serviceType) return;
    lastService.current = formData.serviceType;
    if (!airportPoint) return;
    setAirportPoint(null);
    setFormData((prev) => ({
      ...prev,
      pickupAddress: prev.pickupAddress === airportPoint.address ? '' : prev.pickupAddress,
      dropoffAddress: prev.dropoffAddress === airportPoint.address ? '' : prev.dropoffAddress,
      terminal: ''
    }));
    if (pickupPlaceId === airportPoint.placeId) setPickupPlaceId(undefined);
    if (dropoffPlaceId === airportPoint.placeId) setDropoffPlaceId(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.serviceType]);

  const handleChange = (
    field: keyof CreateBookingRequestDto,
    value: any
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const validateStep = (s: number): boolean => {
    const errs: string[] = [];

    if (s === 1) {
      if (!formData.pickupAddress.trim()) errs.push('Pickup address is required.');
      if (!formData.dropoffAddress.trim()) errs.push('Drop-off address is required.');
      if (!formData.pickupDateTime) errs.push('Pickup date and time is required.');
      if (!derivesEnd && !formData.requestedDropoffDateTime) errs.push('Requested drop-off date and time is required.');

      const pickup = new Date(formData.pickupDateTime);
      const dropoff = new Date(formData.requestedDropoffDateTime);

      if (pickup < new Date(Date.now() - 5 * 60 * 1000)) {
        errs.push('Pickup date and time cannot be in the past.');
      }
      if (!derivesEnd && dropoff <= pickup) {
        errs.push('Requested drop-off time must be strictly after pickup time.');
      }

      if (formData.serviceType === SERVICE_TYPES.HOURLY_HIRE) {
        if ((formData.hourlyHours || 0) < minHireHours) {
          errs.push(`Hourly hire requires a minimum of ${minHireHours} hours.`);
        }
      }

      if (formData.returnJourney && formData.serviceType !== SERVICE_TYPES.HOURLY_HIRE) {
        if (!formData.returnDateTime) errs.push('Enter the date and time for your return journey.');
        else if (new Date(formData.returnDateTime) <= pickup) errs.push('The return journey must be after your pickup.');
      }

      if (formData.serviceType === SERVICE_TYPES.AIRPORT_PICKUP && !airportPoint) {
        errs.push('Choose the arrival airport and terminal.');
      }
      if (formData.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF && !airportPoint) {
        errs.push('Choose the departure airport and terminal.');
      }
    }

    if (s === 2) {
      if (!formData.vehicleSlug) errs.push('Please select a vehicle.');
      if (formData.passengers < 1) errs.push('At least 1 passenger is required.');
      if (selectedVehicleSeats && formData.passengers > selectedVehicleSeats) errs.push(`The ${selectedVehicle?.displayName} seats up to ${selectedVehicleSeats} passengers. Choose a larger vehicle or fewer passengers.`);
      if (formData.largeSuitcases < 0) errs.push('Large suitcase count cannot be negative.');
      if (formData.cabinBags < 0) errs.push('Cabin bag count cannot be negative.');
      if (maxLarge != null && formData.largeSuitcases > maxLarge) errs.push(`The ${selectedVehicle?.displayName} takes up to ${maxLarge} large suitcases. Choose a larger vehicle or fewer suitcases.`);
      if (maxCabin != null && formData.cabinBags > maxCabin) errs.push(`The ${selectedVehicle?.displayName} takes up to ${maxCabin} cabin bags. Choose a larger vehicle or fewer bags.`);
    }

    if (s === 3) {
      if (!formData.bookerName.trim()) errs.push('Booker full name is required.');
      if (!formData.bookerEmail.trim() || !formData.bookerEmail.includes('@')) {
        errs.push('A valid booker email address is required.');
      }
      if (!formData.bookerPhone.trim()) errs.push('Booker telephone number is required.');
      else if (!/^\+?[0-9][0-9 ()-]{6,24}$/.test(formData.bookerPhone.trim())) errs.push('Enter a valid telephone number, for example +44 7700 900123.');
      if (!signedIn && createAccount) {
        if (guestPassword.length < 10) errs.push('Choose a password of at least 10 characters for your customer account.');
        else if (guestPassword !== guestPassword2) errs.push('The two passwords do not match.');
      }

      if (!formData.isPassengerBooker) {
        if (!formData.passengerName?.trim()) errs.push('Lead passenger name is required.');
      }
    }

    if (s === 4) {
      if (!formData.termsAccepted) {
        errs.push('You must acknowledge the booking request terms and privacy notice.');
      }
    }

    setErrors(errs);
    return errs.length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) {
      changeStep(() => setStep((prev) => Math.min(prev + 1, 5)));
    } else {
      // The errors are listed at the top of the form: bring them into view.
      scrollToWizard();
    }
  };

  const handleBack = () => {
    setErrors([]);
    changeStep(() => setStep((prev) => Math.max(prev - 1, 1)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Pressing Enter on an earlier step just moves on; the request is only sent from the payment step.
    if (step < 5) { handleNext(); return; }
    if (!validateStep(4)) { setStep(4); return; }

    setSubmitting(true);
    setErrors([]);

    try {
      const withPlaces: CreateBookingRequestDto = {
        ...formData,
        returnJourney: formData.serviceType === SERVICE_TYPES.HOURLY_HIRE ? false : !!formData.returnJourney,
        returnAddress: formData.returnJourney ? formData.returnAddress || formData.pickupAddress : undefined,
        returnDateTime: formData.returnJourney ? formData.returnDateTime : undefined,
        airportPointId: (isAirportPickup || isAirportDropoff) && airportPoint ? airportPoint.pointId : undefined,
        services: availableServices.length ? (formData.services || []).filter((c) => availableServices.some((o: any) => o.code === c && !(o.minPassengers != null && (Number(formData.passengers) < o.minPassengers || Number(formData.passengers) > o.maxPassengers)))) : [],
        serviceQuantities: formData.serviceQuantities || {},
        pickupPlaceId,
        dropoffPlaceId,
        returnPlaceId: formData.returnJourney ? returnPlaceId : undefined
      };
      const payload = signedIn || !createAccount ? withPlaces : { ...withPlaces, password: guestPassword, confirmPassword: guestPassword2 };
      const result = await submitBookingRequest(payload, idempotencyKey);
      track('booking-submitted', { service: String(formData.serviceType), vehicle: String(formData.vehicleSlug || '') });
      setGuestPassword('');
      setGuestPassword2('');
      // Record how they chose to pay (card opens the secure card page, the link is emailed, cash is noted for the office).
      if (result.paymentToken) {
        const fallback = 'Your request is in. You can pay from the link in your confirmation email.';
        try {
          const res = await fetch(`/api/proxy/api/v1/pay/links/${encodeURIComponent(result.paymentToken)}/choose`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ choice: payChoice }) });
          const data = await res.json().catch(() => ({}));
          if (res.ok && payChoice === 'card') { window.location.href = `/pay/${result.paymentToken}`; return; }
          setPayOutcome(res.ok && data?.message ? data.message : fallback);
        } catch {
          setPayOutcome(fallback);
        }
      }
      setSubmissionResult(result);
    } catch (err: any) {
      setErrors([err.message || 'Submission failed. Please check your details and try again.']);
    } finally {
      setSubmitting(false);
    }
  };

  // SUCCESS RECEIPT STATE
  if (submissionResult) {
    const selectedVeh = vehicles.find((v) => v.slug === formData.vehicleSlug);
    return (
      <div
        className="luxury-card"
        style={{
          maxWidth: '780px',
          margin: '0 auto',
          padding: '48px 32px',
          backgroundColor: '#141A1F',
          border: '1px solid var(--color-gold)',
          textAlign: 'center'
        }}
      >
        <div
          style={{
            width: '64px',
            height: '64px',
            margin: '0 auto 20px auto',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid #10B981',
            borderRadius: '50%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <CheckCircle size={36} color="#10B981" />
        </div>

        <h2 style={{ fontSize: '2rem', marginBottom: '12px', color: '#FFFFFF' }}>
          Booking Request Received
        </h2>

        <div
          style={{
            display: 'inline-block',
            backgroundColor: 'var(--color-gold-muted)',
            border: '1px solid var(--color-gold-border)',
            padding: '8px 20px',
            fontFamily: 'monospace',
            fontSize: '1.2rem',
            color: 'var(--color-gold)',
            marginBottom: '24px'
          }}
        >
          Reference: {submissionResult.reference}
        </div>

        {/* RESTRICTED PENDING WORDING AS REQUIRED BY BRIEF */}
        <div
          style={{
            backgroundColor: 'rgba(215, 182, 93, 0.08)',
            border: '1px solid var(--color-gold-border)',
            padding: '20px',
            textAlign: 'left',
            marginBottom: '32px'
          }}
        >
          <p style={{ color: '#FFFFFF', fontWeight: 500, marginBottom: '8px' }}>
            {submissionResult.message}
          </p>
          <p style={{ fontSize: '0.88rem', color: '#94A3B8', marginBottom: 0 }}>
            Our operations team will review your journey details, vehicle allocation, and schedule.
            A formal quote and booking confirmation will be communicated to{' '}
            <strong style={{ color: '#FFFFFF' }}>{formData.bookerEmail}</strong>.
          </p>
        </div>

        {submissionResult.fare && (
          <div role="note" style={{ backgroundColor: '#0E1215', border: '1px solid var(--color-gold-border)', padding: '20px', textAlign: 'left', marginBottom: '32px' }}>
            <p style={{ color: '#FFFFFF', fontWeight: 600, margin: '0 0 10px' }}>Your fare</p>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: '0.92rem', color: '#CBD5E1' }}>
              {submissionResult.fare.lines.map((l, i) => (
                <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}><span>{l.label}</span><span>{money(l.amountPence)}</span></li>
              ))}
              <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0 2px', borderTop: '1px solid #232B32', marginTop: 6 }}><span>Subtotal before VAT</span><span>{money(submissionResult.fare.netPence)}</span></li>
              <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0' }}><span>VAT at {submissionResult.fare.vatRatePercent}%</span><span>{money(submissionResult.fare.vatPence)}</span></li>
              <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '2px 0', color: '#FFFFFF', fontWeight: 700 }}><span>Total</span><span>{money(submissionResult.fare.totalPence)}</span></li>
            </ul>
            {(submissionResult.fare.services || []).length > 0 && (
              <ServicesSummary services={(submissionResult.fare.services || []).map((x) => ({ ...x, quantity: 1, unitPence: 0, perPassenger: false }))} fareTotalPence={submissionResult.fare.totalPence} grandTotalPence={submissionResult.fare.grandTotalPence} />
            )}
            {submissionResult.paymentToken && (
              <div style={{ marginTop: 16 }} aria-live="polite">
                <p style={{ color: '#FFFFFF', fontWeight: 600, margin: '0 0 6px' }}>Payment</p>
                <p role="status" style={{ color: '#CBD5E1', margin: '0 0 10px' }}>{payOutcome}</p>
                <a className="btn btn-outline" href={`/pay/${submissionResult.paymentToken}`}>Pay {money(submissionResult.fare.totalPence)} by card now</a>
              </div>
            )}
            {!submissionResult.paymentToken && payChoice === 'card' && (
              <div style={{ marginTop: 16 }} role="alert">
                <p style={{ color: '#FFFFFF', fontWeight: 600, margin: '0 0 6px' }}>Payment</p>
                <p style={{ color: '#FBBF24', margin: 0 }}>We could not open the card payment page just now. Your request is saved and nothing has been charged. Our team will send you a payment link, or you can call us to pay.</p>
              </div>
            )}
            <LaterChargesNotice />
          </div>
        )}

        {submissionResult.existingAccount && (
          <div
            role="note"
            style={{ backgroundColor: 'rgba(215, 182, 93, 0.08)', border: '1px solid var(--color-gold)', padding: '20px', textAlign: 'left', marginBottom: '32px' }}
          >
            <p style={{ color: '#FFFFFF', fontWeight: 600, marginBottom: '8px' }}>You already have a Comfort Chauffeurs account</p>
            <p style={{ fontSize: '0.9rem', color: '#CBD5E1', marginBottom: '16px' }}>
              {formData.bookerEmail} is already registered, so this booking has been added to your account. Sign in to your customer portal to follow it, manage your trips and pay.
            </p>
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <a className="btn btn-primary" href={`/auth/login?email=${encodeURIComponent(formData.bookerEmail)}&next=${encodeURIComponent('/customer/dashboard')}`}>Go to customer portal</a>
              <a className="btn btn-outline" href={`/auth/forgot-password?email=${encodeURIComponent(formData.bookerEmail)}`}>Forgot your password? Reset it</a>
            </div>
          </div>
        )}

        {/* Summary Details */}
        <div
          style={{
            textAlign: 'left',
            borderTop: '1px solid #232B32',
            paddingTop: '24px',
            marginBottom: '32px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))',
            gap: '16px',
            fontSize: '0.92rem'
          }}
        >
          <div>
            <span style={{ color: '#94A3B8' }}>Vehicle:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500 }}>{selectedVeh?.displayName}</div>
          </div>
          <div>
            <span style={{ color: '#94A3B8' }}>Service Type:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500, textTransform: 'capitalize' }}>
              {formData.serviceType.replace('-', ' ')}
            </div>
          </div>
          <div>
            <span style={{ color: '#94A3B8' }}>Pickup Date & Time:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500 }}>
              {new Date(formData.pickupDateTime).toLocaleString('en-GB', { timeZone: 'Europe/London' })}
            </div>
          </div>
          <div>
            <span style={{ color: '#94A3B8' }}>Pickup Location:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500 }}>{formData.pickupAddress}</div>
          </div>
          <div>
            <span style={{ color: '#94A3B8' }}>Drop-off Location:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500 }}>{formData.dropoffAddress}</div>
          </div>
          <div>
            <span style={{ color: '#94A3B8' }}>Booker Contact:</span>
            <div style={{ color: '#FFFFFF', fontWeight: 500 }}>
              {formData.bookerName} ({formData.bookerPhone})
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', justifyContent: 'center' }}>
          <Link href="/" className="btn btn-outline">
            Return to Homepage
          </Link>
          <Link href="/our-fleet" className="btn btn-primary">
            Explore Fleet
          </Link>
        </div>
      </div>
    );
  }

  const selectedVehicleObj = vehicles.find((v) => v.slug === formData.vehicleSlug);

  return (
    <div ref={wizardRef} style={{ maxWidth: '1100px', margin: '0 auto', minHeight: '70vh' }}>
      {/* Step Indicator Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '36px',
          borderBottom: '1px solid #232B32',
          paddingBottom: '20px'
        }}
        aria-label="Booking steps"
      >
        {[
          { num: 1, title: 'Journey' },
          { num: 2, title: 'Vehicle & Load' },
          { num: 3, title: 'Contact' },
          { num: 4, title: 'Review' },
          { num: 5, title: 'Payment' }
        ].map((s) => {
          const canJump = s.num !== step && s.num <= maxStep;
          return (
          <div
            key={s.num}
            role={canJump ? 'button' : undefined}
            tabIndex={canJump ? 0 : undefined}
            aria-label={canJump ? `Go to step ${s.num}: ${s.title}` : undefined}
            aria-current={s.num === step ? 'step' : undefined}
            title={canJump ? `Go to ${s.title}` : undefined}
            onClick={canJump ? () => goToStep(s.num) : undefined}
            onKeyDown={canJump ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goToStep(s.num); } } : undefined}
            style={{
              cursor: canJump ? 'pointer' : 'default',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              // Future steps are dimmed with colour, not opacity, so text keeps WCAG AA contrast.
              opacity: 1
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '0px',
                backgroundColor: step >= s.num ? 'var(--color-gold)' : '#232B32',
                color: step >= s.num ? 'var(--color-charcoal)' : '#CBD5E1',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-serif)'
              }}
            >
              {s.num}
            </div>
            <span
              style={{
                fontSize: '0.9rem',
                fontFamily: 'var(--font-serif)',
                display: 'none',
                textDecoration: canJump ? 'underline' : 'none',
                color: step === s.num ? 'var(--color-gold)' : step > s.num ? '#FFFFFF' : '#A8B3C0'
              }}
              className="step-title-desktop"
            >
              {s.title}
            </span>
          </div>
          );
        })}
      </div>

      <ErrorSummary errors={errors} />

      <form onSubmit={handleSubmit} noValidate className={`booking-form${leaving ? " is-leaving" : ""}`}>
        {/* STEP 1: JOURNEY */}
        {step === 1 && (
          <div className="luxury-card" style={{ padding: '36px', backgroundColor: '#141A1F' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', color: '#FFFFFF' }}>
              1. Journey Details
            </h2>
            <p style={{ color: '#94A3B8', fontSize: '0.92rem', marginBottom: '28px' }}>
              Select your service type and travel schedule. All times are handled in London time (GMT/BST).
            </p>

            <FormField id="serviceType" label="Service Type" required>
              <select
                id="serviceType"
                className="form-select"
                value={formData.serviceType}
                onChange={(e) => handleChange('serviceType', e.target.value as ServiceType)}
              >
                <option value={SERVICE_TYPES.POINT_TO_POINT}>Point-to-Point Transfer</option>
                <option value={SERVICE_TYPES.AIRPORT_PICKUP}>Airport Pickup (Inbound Landing)</option>
                <option value={SERVICE_TYPES.AIRPORT_DROPOFF}>Airport Drop-off (Outbound Departure)</option>
                <option value={SERVICE_TYPES.HOURLY_HIRE}>Hourly Hire</option>
              </select>
            </FormField>

            {/* Airport Pickup Details */}
            {formData.serviceType === SERVICE_TYPES.AIRPORT_PICKUP && (
              <div
                style={{
                  backgroundColor: '#0E1215',
                  border: '1px solid var(--color-gold-border)',
                  padding: '24px',
                  marginBottom: '24px'
                }}
              >
                <h4 style={{ color: 'var(--color-gold)', fontSize: '1.1rem', marginBottom: '16px' }}>
                  Flight details
                </h4>
                <div className="grid-2">
                  <FormField id="flightNumber" label="Flight Number">
                    <input
                      id="flightNumber"
                      type="text"
                      className="form-input"
                      placeholder="e.g. BA123"
                      value={formData.flightNumber || ''}
                      onChange={(e) => handleChange('flightNumber', e.target.value)}
                    />
                  </FormField>

                  <FormField id="airline" label="Airline (Optional)">
                    <input
                      id="airline"
                      type="text"
                      className="form-input"
                      placeholder="e.g. British Airways"
                      value={formData.airline || ''}
                      onChange={(e) => handleChange('airline', e.target.value)}
                    />
                  </FormField>
                </div>

              </div>
            )}

            {/* Airport Drop-off Details */}
            {formData.serviceType === SERVICE_TYPES.AIRPORT_DROPOFF && (
              <div
                style={{
                  backgroundColor: '#0E1215',
                  border: '1px solid var(--color-gold-border)',
                  padding: '24px',
                  marginBottom: '24px'
                }}
              >
                <h4 style={{ color: 'var(--color-gold)', fontSize: '1.1rem', marginBottom: '16px' }}>
                  Departure Flight Information
                </h4>
                <div className="grid-2">
                  <FormField id="flightNumber" label="Outbound Flight Number">
                    <input
                      id="flightNumber"
                      type="text"
                      className="form-input"
                      placeholder="e.g. VS10"
                      value={formData.flightNumber || ''}
                      onChange={(e) => handleChange('flightNumber', e.target.value)}
                    />
                  </FormField>

                  <FormField id="airline" label="Airline (Optional)">
                    <input
                      id="airline"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Virgin Atlantic"
                      value={formData.airline || ''}
                      onChange={(e) => handleChange('airline', e.target.value)}
                    />
                  </FormField>
                </div>
              </div>
            )}

            {/* Hourly Hire Hours */}
            {formData.serviceType === SERVICE_TYPES.HOURLY_HIRE && (
              <div
                style={{
                  backgroundColor: '#0E1215',
                  border: '1px solid var(--color-gold-border)',
                  padding: '20px',
                  marginBottom: '24px'
                }}
              >
                <FormField
                  id="hourlyHours"
                  label={`Hire Duration (Minimum ${minHireHours} Hours)`}
                  hint={`Minimum ${minHireHours} hours. Each hour includes 10 miles; extra time or miles are charged after the journey.`}
                  required
                >
                  <CountInput id="hourlyHours" min={minHireHours} max={72} className="form-input" value={Number(formData.hourlyHours) || minHireHours} onChange={(n) => handleChange('hourlyHours', n)} />
                </FormField>
              </div>
            )}

            {/* Addresses */}
            <div className="grid-2">
              {isAirportPickup ? (
                <FormField id="arrivalAirportSelect" label="Arrival airport and terminal" hint="Search by airport name, code (LHR) or terminal. This is where your chauffeur meets you." required>
                  <AirportSelect id="arrivalAirportSelect" kind="arrival_pickup" className="form-input" value={airportPoint} onChange={pickAirport} />
                </FormField>
              ) : (
              <FormField
                id="pickupAddress"
                label="Pickup Address / Postcode"
                hint="Start typing for suggestions, or enter the full address."
                required
              >
                <AddressInput
                  id="pickupAddress"
                  className="form-input"
                  placeholder="e.g. 515 Battersea Park Road, London SW11 3BN"
                  value={formData.pickupAddress}
                  onChange={(text, placeId) => {
                    setFormData((prev) => ({ ...prev, pickupAddress: text, ...(prev.returnJourney && !returnTouched ? { returnAddress: text } : {}) }));
                    setPickupPlaceId(placeId);
                    if (formData.returnJourney && !returnTouched) setReturnPlaceId(placeId);
                  }}
                />
              </FormField>
              )}

              {isAirportDropoff ? (
                <FormField id="departureAirportSelect" label="Departure airport and terminal" hint="Search by airport name, code (LHR) or terminal. This is where your chauffeur drops you." required>
                  <AirportSelect id="departureAirportSelect" kind="departure_dropoff" className="form-input" value={airportPoint} onChange={pickAirport} />
                </FormField>
              ) : (
              <FormField
                id="dropoffAddress"
                label="Drop-off Address / Postcode"
                hint="Full destination address, venue or hotel."
                required
              >
                <AddressInput
                  id="dropoffAddress"
                  className="form-input"
                  placeholder="e.g. Mayfair, London W1J or Heathrow T5"
                  value={formData.dropoffAddress}
                  onChange={(text, placeId) => { handleChange('dropoffAddress', text); setDropoffPlaceId(placeId); }}
                />
              </FormField>
              )}
            </div>

            {/* Return journey: the passenger travels back too, charged at the full rate both ways */}
            {formData.serviceType !== SERVICE_TYPES.HOURLY_HIRE && (
              <div style={{ margin: '4px 0 18px' }}>
                <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', color: '#E5E7EB' }}>
                  <input
                    type="checkbox"
                    checked={!!formData.returnJourney}
                    onChange={(e) => {
                      const on = e.target.checked;
                      setFormData((prev) => {
                        if (!on) return { ...prev, returnJourney: false };
                        const start = new Date(prev.pickupDateTime);
                        let when = prev.returnDateTime;
                        if (!when && !Number.isNaN(start.getTime())) {
                          const back = new Date(start.getTime() + 4 * 3600000);
                          const pad = (n: number) => String(n).padStart(2, '0');
                          when = `${back.getFullYear()}-${pad(back.getMonth() + 1)}-${pad(back.getDate())}T${pad(back.getHours())}:${pad(back.getMinutes())}`;
                        }
                        return { ...prev, returnJourney: true, returnAddress: prev.returnAddress || prev.pickupAddress, returnDateTime: when };
                      });
                      if (on && !returnTouched) setReturnPlaceId(pickupPlaceId);
                    }}
                  />
                  <span><strong>Return journey</strong>: I will travel back too</span>
                </label>
                {formData.returnJourney && (
                  <div style={{ backgroundColor: '#0E1215', border: '1px solid var(--color-gold-border)', padding: '16px', marginTop: 10 }}>
                    <div className="grid-2">
                      <FormField id="returnAddress" label="Return drop-off" hint="Filled in with your pickup address. Change it if you are returning somewhere else.">
                        <AddressInput
                          id="returnAddress"
                          className="form-input"
                          placeholder="Where should we take you back to?"
                          value={formData.returnAddress || ''}
                          onChange={(text, placeId) => { setReturnTouched(true); handleChange('returnAddress', text); setReturnPlaceId(placeId); }}
                        />
                      </FormField>
                      <FormField id="returnDateTime" label="Return pickup date & time (Europe/London)" hint="When we collect you from your drop-off address." required>
                        <DateTimeInput id="returnDateTime" className="form-input" value={formData.returnDateTime || ''} onChange={(e) => handleChange('returnDateTime', e.target.value)} />
                      </FormField>
                    </div>
                    <p style={{ color: '#94A3B8', fontSize: '0.82rem', margin: '8px 0 0' }}>With a return journey every mile you travel is charged at the full per-mile rate, and there is no separate empty-return charge.</p>
                  </div>
                )}
              </div>
            )}

            {/* Dates */}
            <div className={derivesEnd ? undefined : 'grid-2'}>
              <FormField id="pickupDateTime" label="Pickup Date & Time (Europe/London)" required>
                <DateTimeInput
                  id="pickupDateTime"
                 
                  className="form-input"
                  value={formData.pickupDateTime}
                  onChange={(e) => handleChange('pickupDateTime', e.target.value)}
                />
              </FormField>

              {!derivesEnd && (
              <FormField
                id="requestedDropoffDateTime"
                label="Requested Drop-off Date & Time"
                hint="Requested drop-off time (subject to London traffic/routing, not a guaranteed exact arrival)."
                required
              >
                <DateTimeInput
                  id="requestedDropoffDateTime"
                 
                  className="form-input"
                  value={formData.requestedDropoffDateTime}
                  onChange={(e) => handleChange('requestedDropoffDateTime', e.target.value)}
                />
              </FormField>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '28px' }}>
              <button type="button" onClick={handleNext} className="btn btn-primary">
                <span>Next: Vehicle & Load</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: VEHICLE & LOAD */}
        {step === 2 && (
          <div className="luxury-card" style={{ padding: '36px', backgroundColor: '#141A1F' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', color: '#FFFFFF' }}>
              2. Vehicle Selection & Capacity
            </h2>
            <p style={{ color: '#94A3B8', fontSize: '0.92rem', marginBottom: '28px' }}>
              Select one vehicle for this request. For multiple vehicles, please contact our office.
            </p>

            <div className="veh-grid" role="radiogroup" aria-label="Choose a vehicle">
              {vehicles.map((v) => {
                const isSelected = formData.vehicleSlug === v.slug;
                const luggage =
                  v.maxLargeSuitcases != null
                    ? `${v.maxLargeSuitcases} large suitcase${v.maxLargeSuitcases === 1 ? '' : 's'}${v.maxCabinBags != null ? ` · ${v.maxCabinBags} cabin` : ''}`
                    : v.publishedBagLabel;
                return (
                  <label key={v.slug} className={`veh-card${isSelected ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="vehicleSelection"
                      className="veh-radio"
                      checked={isSelected}
                      onChange={() => handleChange('vehicleSlug', v.slug)}
                    />
                    <span className="veh-head">
                      <span className="veh-name">{v.displayName}</span>
                      <span className="veh-specs">
                        <span><Users size={15} aria-hidden="true" /> Up to {v.verifiedPassengerCapacity || 3} passengers</span>
                        {luggage ? <span><Briefcase size={15} aria-hidden="true" /> {luggage}</span> : null}
                        {formData.serviceType === 'hourly-hire' && v.publishedMinHours ? (
                          <span><Clock size={15} aria-hidden="true" /> Minimum {v.publishedMinHours} hours</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="veh-row">
                      <span className="veh-photo">
                        <VehiclePhoto src={v.publicImagePath} slug={v.slug} sizes="(max-width: 700px) 90vw, 240px" />
                      </span>
                      <ul className="veh-feats">
                        {(v.features || []).slice(0, 3).map((f) => (
                          <li key={f}><CheckCircle size={16} aria-hidden="true" /> {f}</li>
                        ))}
                      </ul>
                      <span className="veh-select">
                        {vehiclePrices[v.slug] != null ? (
                          <span className="veh-price-block">
                            <span className="veh-select-note">Your journey price</span>
                            <span className="veh-price-amt">{money(vehiclePrices[v.slug] as number)}</span>
                            <span className="veh-price-vat">including VAT</span>
                          </span>
                        ) : pricesBusy ? (
                          <span className="veh-select-note">Calculating price…</span>
                        ) : (
                          <span className="veh-select-note">Price shown once your journey is entered</span>
                        )}
                        <span className="veh-select-btn">{isSelected ? 'Selected' : 'Select vehicle'} {isSelected ? <CheckCircle size={18} aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}</span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Multi-vehicle notice */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                backgroundColor: 'rgba(215, 182, 93, 0.08)',
                border: '1px solid var(--color-gold-border)',
                padding: '14px 18px',
                marginBottom: '28px'
              }}
            >
              <Info size={18} color="var(--color-gold)" style={{ flexShrink: 0 }} />
              <div style={{ fontSize: '0.88rem', color: '#E2E8F0' }}>
                Need more than one vehicle for a delegation or wedding party?{' '}
                <Link href="/contact-us" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>
                  Contact Us directly
                </Link>{' '}
                for bespoke multi-vehicle coordination.
              </div>
            </div>

            {/* Passenger & Luggage Counts */}
            <div className="grid-3">
              <FormField id="passengers" label={`Passengers (up to ${seatLimit})`} required hint={selectedVehicleSeats ? `This vehicle seats ${selectedVehicleSeats}. Choose a larger vehicle for more.` : undefined}>
                <CountInput id="passengers" min={1} max={seatLimit} className="form-input" value={Number(formData.passengers) || 1} onChange={(n) => handleChange('passengers', n)} />
              </FormField>

              <FormField id="largeSuitcases" label={maxLarge != null ? `Large Suitcases (up to ${maxLarge})` : 'Large Suitcases (>= 0)'} required hint={maxLarge != null ? `This vehicle takes up to ${maxLarge}. Choose a larger vehicle for more.` : undefined}>
                <CountInput id="largeSuitcases" min={0} max={maxLarge ?? 20} className="form-input" value={Number(formData.largeSuitcases) || 0} onChange={(n) => handleChange('largeSuitcases', n)} />
              </FormField>

              <FormField id="cabinBags" label={maxCabin != null ? `Cabin Bags (up to ${maxCabin})` : 'Cabin Bags (>= 0)'} required hint={maxCabin != null ? `This vehicle takes up to ${maxCabin}. Choose a larger vehicle for more.` : undefined}>
                <CountInput id="cabinBags" min={0} max={maxCabin ?? 20} className="form-input" value={Number(formData.cabinBags) || 0} onChange={(n) => handleChange('cabinBags', n)} />
              </FormField>
            </div>

            <div style={{ backgroundColor: '#0E1215', border: '1px solid var(--color-gold-border)', padding: '20px', marginBottom: '24px' }}>
              <h4 style={{ color: 'var(--color-gold)', fontSize: '1.05rem', margin: '0 0 6px' }}>Optional services</h4>
              <p style={{ color: '#94A3B8', fontSize: '0.85rem', margin: '0 0 14px' }}>
                Choose only what you need. Child seats are added to your fare.
              </p>
              <FormField id="childSeats" label="Child seats">
                <select
                  id="childSeats"
                  className="form-select"
                  value={formData.childSeats || 0}
                  onChange={(e) => handleChange('childSeats', parseInt(e.target.value, 10))}
                >
                  <option value={0}>None</option>
                  <option value={1}>1 child seat</option>
                  <option value={2}>2 child seats</option>
                </select>
              </FormField>
              {availableServices.length > 0 && (
                <div style={{ display: 'grid', gap: '12px', marginTop: '4px' }}>
                  <p style={{ color: '#CBD5E1', fontSize: '0.85rem', margin: 0 }}>
                    <strong style={{ color: '#FFF' }}>Services at the airport.</strong> These are charged <strong>after your journey</strong>, per passenger, with VAT shown separately. They are not in the fare below.
                  </p>
                  {availableServices.map((o: any) => {
                    const on = (formData.services || []).includes(o.code);
                    const price = (p: number) => `£${(p / 100).toFixed(2)}`;
                    const pax = Number(formData.passengers) || 1;
                    const outOfRange = o.minPassengers != null && (pax < o.minPassengers || pax > o.maxPassengers);
                    return (
                      <div key={o.code}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: outOfRange ? 'not-allowed' : 'pointer', opacity: outOfRange ? 0.6 : 1 }}>
                          <input
                            type="checkbox"
                            checked={on && !outOfRange}
                            disabled={outOfRange}
                            onChange={(e) => toggleService(o.code, e.target.checked)}
                            style={{ width: '18px', height: '18px', accentColor: 'var(--color-gold)', marginTop: 2 }}
                          />
                          <span style={{ fontSize: '0.92rem', color: '#E2E8F0' }}>
                            {o.name} <span style={{ color: 'var(--color-gold)' }}>{o.summary || `${price(o.amountPence)}${o.perPassenger ? ' per passenger' : ''} + VAT`}</span>
                            {o.description && <span style={{ display: 'block', color: '#94A3B8', fontSize: '0.8rem' }}>{o.description}</span>}
                            {outOfRange && <span style={{ display: 'block', color: '#F59E0B', fontSize: '0.8rem' }}>Available for groups of {o.minPassengers} to {o.maxPassengers} passengers. Please contact us for a different group size.</span>}
                          </span>
                        </label>
                        {on && o.perUnit && !outOfRange && (
                          <FormField id={`qty-${o.code}`} label={`How many ${o.unitLabel || 'units'}? (up to ${o.maxQuantity})`}>
                            <CountInput id={`qty-${o.code}`} min={1} max={o.maxQuantity} className="form-input" value={(formData.serviceQuantities || {})[o.code] || 1} onChange={(n) => setServiceQuantity(o.code, n)} />
                          </FormField>
                        )}
                        {on && o.code === 'meet_and_greet' && (
                          <FormField id="signboardName" label="Name on the chauffeur's signboard">
                            <input
                              id="signboardName"
                              type="text"
                              className="form-input"
                              placeholder="e.g. Mr. Smith / ACME Corp"
                              value={formData.signboardName || ''}
                              onChange={(e) => handleChange('signboardName', e.target.value)}
                            />
                          </FormField>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <FormField
              id="specialBaggageNotes"
              label="Special Baggage / Golf Clubs (Optional)"
              hint="Specify oversized luggage or musical instruments."
            >
              <input
                id="specialBaggageNotes"
                type="text"
                className="form-input"
                placeholder="e.g. 2 sets of golf clubs"
                value={formData.specialBaggageNotes || ''}
                onChange={(e) => handleChange('specialBaggageNotes', e.target.value)}
              />
            </FormField>

            {/* The fare appears once the vehicle and the services are chosen, and follows them */}
            <h4 style={{ color: 'var(--color-gold)', fontSize: '1.05rem', margin: '8px 0 6px' }}>Your fare</h4>
            <FareEstimate
              vehicleSlug={formData.vehicleSlug}
              serviceType={formData.serviceType}
              hours={Number(formData.hourlyHours) || undefined}
              pickup={{ text: formData.pickupAddress, placeId: pickupPlaceId }}
              dropoff={{ text: formData.dropoffAddress, placeId: dropoffPlaceId }}
              returnJourney={!!formData.returnJourney}
              returnTo={{ text: formData.returnAddress || '', placeId: returnPlaceId }}
              pickupDateTime={londonLocalToIso(formData.pickupDateTime) || undefined}
              extras={fareExtras}
              showNotice
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '28px' }}>
              <button type="button" onClick={handleBack} className="btn btn-outline">
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <button type="button" onClick={handleNext} className="btn btn-primary">
                <span>Next: Contact Details</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: CONTACT DETAILS */}
        {step === 3 && (
          <div className="luxury-card" style={{ padding: '36px', backgroundColor: '#141A1F' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', color: '#FFFFFF' }}>
              3. Booker & Passenger Details
            </h2>
            <p style={{ color: '#94A3B8', fontSize: '0.92rem', marginBottom: '28px' }}>
              No account needed. Tell us who to contact about this booking. Fields marked * are required.
            </p>

            <h4 style={{ color: 'var(--color-gold)', fontSize: '0.78rem', letterSpacing: '0.14em', textTransform: 'uppercase', margin: '0 0 12px' }}>Your details</h4>

            <div className="grid-2">
              <FormField id="bookerName" label="Full Name" required>
                <input
                  id="bookerName"
                  type="text"
                  className="form-input"
                  placeholder="e.g. Lord James Hamilton"
                  value={formData.bookerName}
                  onChange={(e) => handleChange('bookerName', e.target.value)}
                />
              </FormField>

              <FormField id="bookerEmail" label="Email Address" required>
                <input
                  id="bookerEmail"
                  type="email"
                  className="form-input"
                  placeholder="e.g. james@hamilton.co.uk"
                  value={formData.bookerEmail}
                  onChange={(e) => handleChange('bookerEmail', e.target.value)}
                />
              </FormField>
            </div>

            <FormField id="bookerPhone" label="Contact Telephone Number" required>
              <input
                id="bookerPhone"
                type="tel"
                className="form-input"
                placeholder="e.g. +44 7700 900077"
                value={formData.bookerPhone}
                onChange={(e) => handleChange('bookerPhone', e.target.value)}
              />
            </FormField>
            <div style={{ margin: '-6px 0 18px' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontSize: '0.88rem', color: '#CBD5E1', lineHeight: 1.5 }}>
                <input type="checkbox" checked={formData.smsUpdates !== false} onChange={(e) => handleChange('smsUpdates', e.target.checked)} style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--color-gold)' }} />
                <span>Text me updates about this booking (confirmation, chauffeur details and a pickup reminder)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontSize: '0.88rem', color: '#CBD5E1', lineHeight: 1.5, marginTop: 8 }}>
                <input type="checkbox" checked={formData.whatsappUpdates === true} onChange={(e) => handleChange('whatsappUpdates', e.target.checked)} style={{ width: 18, height: 18, marginTop: 2, accentColor: 'var(--color-gold)' }} />
                <span>Also send these on WhatsApp to the same number</span>
              </label>
            </div>

            <h4 style={{ color: 'var(--color-gold)', fontSize: '0.78rem', letterSpacing: '0.14em', textTransform: 'uppercase', margin: '28px 0 12px', paddingTop: 20, borderTop: '1px solid #232B32' }}>Who is travelling</h4>
            <div style={{ margin: '0 0 20px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formData.isPassengerBooker}
                  onChange={(e) => handleChange('isPassengerBooker', e.target.checked)}
                  style={{ width: '18px', height: '18px', accentColor: 'var(--color-gold)' }}
                />
                <span style={{ fontSize: '0.92rem', color: '#E2E8F0' }}>
                  I am the lead passenger travelling in the vehicle
                </span>
              </label>
            </div>

            {!formData.isPassengerBooker && (
              <div
                style={{
                  backgroundColor: '#0E1215',
                  border: '1px solid #232B32',
                  padding: '20px',
                  marginBottom: '20px'
                }}
              >
                <h4 style={{ color: 'var(--color-gold)', fontSize: '1rem', marginBottom: '14px' }}>
                  Lead Passenger Details
                </h4>
                <div className="grid-2">
                  <FormField id="passengerName" label="Passenger Full Name" required>
                    <input
                      id="passengerName"
                      type="text"
                      className="form-input"
                      value={formData.passengerName || ''}
                      onChange={(e) => handleChange('passengerName', e.target.value)}
                    />
                  </FormField>

                  <FormField id="passengerPhone" label="Passenger Mobile Phone">
                    <input
                      id="passengerPhone"
                      type="tel"
                      className="form-input"
                      value={formData.passengerPhone || ''}
                      onChange={(e) => handleChange('passengerPhone', e.target.value)}
                    />
                  </FormField>
                </div>
              </div>
            )}

            <h4 style={{ color: 'var(--color-gold)', fontSize: '0.78rem', letterSpacing: '0.14em', textTransform: 'uppercase', margin: '28px 0 12px', paddingTop: 20, borderTop: '1px solid #232B32' }}>Special requests</h4>
            <FormField id="journeyNotes" label="Special Requests / Notes (Optional)">
              <textarea
                id="journeyNotes"
                rows={3}
                className="form-textarea"
                placeholder="Any special itinerary stops, refreshments preference, or instructions for the chauffeur..."
                value={formData.journeyNotes || ''}
                onChange={(e) => handleChange('journeyNotes', e.target.value)}
              />
            </FormField>

            {!signedIn && (
              <div style={{ marginTop: 12, padding: '20px', border: '1.5px solid var(--color-gold)', background: 'rgba(215, 182, 93, 0.07)', borderRadius: 10 }}>
                <h4 style={{ color: 'var(--color-gold)', fontSize: '0.8rem', letterSpacing: '0.14em', textTransform: 'uppercase', margin: '0 0 12px' }}>Recommended: create your free account</h4>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={createAccount}
                    onChange={(e) => setCreateAccount(e.target.checked)}
                    style={{ width: '18px', height: '18px', marginTop: 2, accentColor: 'var(--color-gold)' }}
                  />
                  <span style={{ fontSize: '0.92rem', color: '#E2E8F0' }}>
                    <b style={{ color: '#FFFFFF' }}>Create an account to manage my bookings</b>
                    <span style={{ display: 'block', fontSize: '0.82rem', color: '#94A3B8', marginTop: 2 }}>
                      Track your trips, quotes and receipts online. Already have an account? <Link href="/auth/login?next=/book" style={{ color: 'var(--color-gold)' }}>Sign in</Link> first.
                    </span>
                  </span>
                </label>
                {createAccount && (
                  <div style={{ backgroundColor: '#0E1215', border: '1px solid var(--color-gold-border)', padding: '20px', marginTop: 14 }}>
                    <p style={{ color: '#94A3B8', fontSize: '0.85rem', margin: '0 0 14px' }}>
                      Your booking goes ahead either way. We email you a link; click it to switch your account on.
                    </p>
                    <div className="grid-2">
                      <FormField id="guestPassword" label="Password" required hint="At least 10 characters.">
                        <input id="guestPassword" type="password" autoComplete="new-password" className="form-input" minLength={10} maxLength={128} value={guestPassword} onChange={(e) => setGuestPassword(e.target.value)} />
                      </FormField>
                      <FormField id="guestPassword2" label="Re-enter password" required>
                        <input id="guestPassword2" type="password" autoComplete="new-password" className="form-input" minLength={10} maxLength={128} value={guestPassword2} onChange={(e) => setGuestPassword2(e.target.value)} />
                      </FormField>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '28px' }}>
              <button type="button" onClick={handleBack} className="btn btn-outline">
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <button type="button" onClick={handleNext} className="btn btn-primary">
                <span>Next: Review & Submit</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: REVIEW & SUBMIT */}
        {step === 4 && (
          <div className="luxury-card" style={{ padding: '36px', backgroundColor: '#141A1F' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', color: '#FFFFFF' }}>
              4. Review & Submit Request
            </h2>
            <p style={{ color: '#94A3B8', fontSize: '0.92rem', marginBottom: '28px' }}>
              Please inspect all details before submitting. The fare below is worked out from your vehicle and journey, with VAT shown separately. You can pay it
              as soon as you submit, or later; our team confirms availability.
            </p>

            <div style={{ marginBottom: '24px' }}>
              <FareEstimate
                vehicleSlug={formData.vehicleSlug}
                serviceType={formData.serviceType}
                hours={Number(formData.hourlyHours) || undefined}
                pickup={{ text: formData.pickupAddress, placeId: pickupPlaceId }}
                dropoff={{ text: formData.dropoffAddress, placeId: dropoffPlaceId }}
                returnJourney={!!formData.returnJourney}
                returnTo={{ text: formData.returnAddress || '', placeId: returnPlaceId }}
                showNotice
                pickupDateTime={londonLocalToIso(formData.pickupDateTime) || undefined}
                extras={fareExtras}
              />
            </div>

            <div
              style={{
                backgroundColor: '#0E1215',
                border: '1px solid #232B32',
                padding: '24px',
                marginBottom: '28px',
                display: 'flex',
                flexDirection: 'column',
                gap: '16px',
                fontSize: '0.92rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #1E262E', paddingBottom: '10px' }}>
                <span style={{ color: '#94A3B8' }}>Selected Vehicle</span>
                <span style={{ color: '#FFFFFF', fontWeight: 600 }}>{selectedVehicleObj?.displayName}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #1E262E', paddingBottom: '10px' }}>
                <span style={{ color: '#94A3B8' }}>Service Type</span>
                <span style={{ color: '#FFFFFF', textTransform: 'capitalize' }}>
                  {formData.serviceType.replace('-', ' ')}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #1E262E', paddingBottom: '10px' }}>
                <span style={{ color: '#94A3B8' }}>Pickup</span>
                <span style={{ color: '#FFFFFF', textAlign: 'right' }}>
                  {formData.pickupAddress} at{' '}
                  {new Date(formData.pickupDateTime).toLocaleString('en-GB', { timeZone: 'Europe/London' })}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #1E262E', paddingBottom: '10px' }}>
                <span style={{ color: '#94A3B8' }}>Drop-off</span>
                <span style={{ color: '#FFFFFF', textAlign: 'right' }}>
                  {formData.dropoffAddress}
                  {!derivesEnd && (
                    <>
                      {' '}(requested:{' '}
                      {new Date(formData.requestedDropoffDateTime).toLocaleString('en-GB', { timeZone: 'Europe/London' })})
                    </>
                  )}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #1E262E', paddingBottom: '10px' }}>
                <span style={{ color: '#94A3B8' }}>Passengers & Luggage</span>
                <span style={{ color: '#FFFFFF' }}>
                  {formData.passengers} Passengers, {formData.largeSuitcases} Large, {formData.cabinBags} Cabin
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#94A3B8' }}>Booker</span>
                <span style={{ color: '#FFFFFF' }}>
                  {formData.bookerName} ({formData.bookerEmail}, {formData.bookerPhone})
                </span>
              </div>
            </div>

            {/* Mandatory Commercial Terms Notice */}
            <div
              style={{
                backgroundColor: 'rgba(215, 182, 93, 0.08)',
                border: '1px solid var(--color-gold-border)',
                padding: '20px',
                marginBottom: '24px'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <ShieldCheck size={22} color="var(--color-gold)" style={{ flexShrink: 0, marginTop: '2px' }} />
                <p style={{ fontSize: '0.88rem', color: '#E2E8F0', marginBottom: 0 }}>
                  <strong>Important Notice:</strong> Submission of this form constitutes a single-vehicle
                  booking request. Your booking is subject to vehicle availability and written confirmation by Comfort Chauffeurs.
                  All prices are subject to VAT, car park, and airport drop-off fees where applicable.
                </p>
              </div>
            </div>

            {/* Terms and Conditions Checkbox */}
            <div style={{ marginBottom: '28px' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={formData.termsAccepted}
                  onChange={(e) => handleChange('termsAccepted', e.target.checked)}
                  style={{ width: '20px', height: '20px', marginTop: '2px', accentColor: 'var(--color-gold)' }}
                  required
                />
                <span style={{ fontSize: '0.88rem', color: '#CBD5E1', lineHeight: 1.5 }}>
                  I acknowledge and accept the{' '}
                  <Link href="/terms" target="_blank" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>
                    Terms & Conditions
                  </Link>{' '}
                  and have read the{' '}
                  <Link href="/privacy" target="_blank" style={{ color: 'var(--color-gold)', textDecoration: 'underline' }}>
                    Privacy Notice
                  </Link>
                  . I understand this request is subject to office availability and confirmation.
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <button type="button" onClick={handleBack} className="btn btn-outline" disabled={submitting}>
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>

              <button type="button" className="btn btn-primary" onClick={handleNext}>
                <span>Next: Payment</span>
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="luxury-card" style={{ padding: '36px', backgroundColor: '#141A1F' }}>
            <h2 style={{ fontSize: '1.6rem', marginBottom: '8px', color: '#FFFFFF' }}>5. Payment</h2>
            <p style={{ color: '#94A3B8', fontSize: '0.92rem', marginBottom: '24px' }}>
              Choose how you would like to pay the fare. Nothing is charged until you pay: choosing only tells us what to expect. Waiting time, parking, tolls and other
              charges that apply after your journey are added later, and you pay those afterwards.
            </p>

            <div style={{ marginBottom: '24px' }}>
              <FareEstimate
                vehicleSlug={formData.vehicleSlug}
                serviceType={formData.serviceType}
                hours={Number(formData.hourlyHours) || undefined}
                pickup={{ text: formData.pickupAddress, placeId: pickupPlaceId }}
                dropoff={{ text: formData.dropoffAddress, placeId: dropoffPlaceId }}
                returnJourney={!!formData.returnJourney}
                returnTo={{ text: formData.returnAddress || '', placeId: returnPlaceId }}
                pickupDateTime={londonLocalToIso(formData.pickupDateTime) || undefined}
                extras={fareExtras}
              />
            </div>

            <fieldset style={{ border: 'none', padding: 0, margin: '0 0 28px' }}>
              <legend style={{ color: '#FFFFFF', fontWeight: 600, marginBottom: 12 }}>How would you like to pay?</legend>
              <div style={{ display: 'grid', gap: 10 }}>
                {([
                  ['card', 'Pay by card now', 'Visa, Mastercard or debit card on a secure Stripe page, opened as soon as you submit.'],
                  ['link', 'Email me a payment link', `We email a secure payment link to ${formData.bookerEmail || 'you'}. Pay when ready, or forward it to whoever is paying.`],
                  ['cash', 'I will pay cash', 'To your chauffeur or at our office. We record it when it is received.'],
                  ['later', 'Pay later', 'Use the payment link in your confirmation email or pay from your customer account.']
                ] as const).map(([value, title, hint]) => (
                  <label key={value} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', cursor: 'pointer', padding: '14px 16px', border: payChoice === value ? '1px solid var(--color-gold)' : '1px solid #232B32', backgroundColor: payChoice === value ? 'rgba(215, 182, 93, 0.08)' : '#0E1215' }}>
                    <input type="radio" name="payChoice" value={value} checked={payChoice === value} onChange={() => setPayChoice(value)} style={{ marginTop: 3, accentColor: 'var(--color-gold)' }} />
                    <span>
                      <strong style={{ color: '#FFFFFF' }}>{title}</strong>
                      <span style={{ display: 'block', color: '#94A3B8', fontSize: '0.85rem' }}>{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <button type="button" onClick={handleBack} className="btn btn-outline" disabled={submitting}>
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>

              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Submitting Request...' : payChoice === 'card' ? 'Submit and pay by card' : 'Submit Booking Request'}
              </button>
            </div>
          </div>
        )}
      </form>

      <style jsx>{`
        @media (min-width: 640px) {
          :global(.step-title-desktop) {
            display: inline !important;
          }
        }
      `}</style>
    </div>
  );
};
