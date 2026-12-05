import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useAuth } from '../../src/auth/AuthContext';
import { api } from '../../src/api/client';
import {
  bookingDraftStorage,
  initialBookingDraft,
  BookingDraftState
} from '../../src/storage/bookingDraft';
import { SEED_VEHICLES, Vehicle } from '@comfort-chauffeurs/contracts';
import * as Location from 'expo-location';
import { PickerField } from '../../src/components/PickerField';
import { FareCard, WEB_BASE_URL, gbp as gbpFromPence } from '../../src/components/FareCard';
import { AddressSuggestions } from '../../src/components/AddressSuggestions';
import { VehicleImage, hasVehicleImage } from '../../src/components/VehicleImage';
import { AirportPicker, AirportPick } from '../../src/components/AirportPicker';

const HEATHROW_DEFAULT = 'London Heathrow Airport (LHR), TW6'; // older drafts used this as the starting address

const LONDON_AIRPORTS = [
  'Heathrow (LHR)',
  'Gatwick (LGW)',
  'London Stansted (STN)',
  'Luton (LTN)',
  'London City (LCY)',
  'Farnborough (FAB)',
  'Biggin Hill (BQH)'
];

export default function CustomerBookScreen() {
  const router = useRouter();
  const searchParams = useLocalSearchParams();
  const { user } = useAuth();
  const initializedRef = useRef(false);

  const [step, setStep] = useState<number>(1);
  // How the customer says they will pay (step 6). Recorded when the request is sent; nothing is charged by choosing.
  const [payChoice, setPayChoice] = useState<'card' | 'link' | 'cash' | 'later'>('card');
  // The optional services on offer (Windsor Suite, meet and greet, ...), with prices before VAT.
  const [serviceOptions, setServiceOptions] = useState<any[]>([]);
  const [draft, setDraft] = useState<BookingDraftState>(initialBookingDraft);
  const [vehicles, setVehicles] = useState<Vehicle[]>(SEED_VEHICLES);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 1. Fetch fleet specifications once on mount
  useEffect(() => {
    let mounted = true;
    api
      .getVehicles()
      .then((vehList) => {
        if (mounted && Array.isArray(vehList) && vehList.length > 0) {
          setVehicles(SEED_VEHICLES);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

  // 2. Load booking draft or profile initial defaults once on mount
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    let mounted = true;
    const vehicleParam = typeof searchParams?.vehicle === 'string' ? searchParams.vehicle : undefined;
    const isRepeat = !!searchParams?.repeat;

    bookingDraftStorage.getDraft().then((saved) => {
      if (!mounted) return;
      if (saved && !isRepeat) {
        setDraft({ ...initialBookingDraft, ...saved });
      } else {
        setDraft((prev) => ({
          ...prev,
          bookerName: user?.fullName || prev.bookerName,
          bookerEmail: user?.email || prev.bookerEmail,
          bookerPhone: user?.phone || prev.bookerPhone,
          vehicleSlug: vehicleParam || prev.vehicleSlug
        }));
      }
      setDraftLoaded(true);
    });

    return () => {
      mounted = false;
    };
  }, []);

  // Autosave draft on edits
  const updateDraft = (updates: Partial<BookingDraftState>) => {
    setDraft((prev) => {
      const next = { ...prev, ...updates };
      bookingDraftStorage.saveDraft(next).catch(() => {});
      return next;
    });
  };

  const selectedVehicle =
    vehicles.find((v) => v.slug === draft.vehicleSlug) || vehicles[0];
  // The fewest hours this vehicle can be hired for, as set in Admin > Pricing. A half hour rounds up to the next whole hour.
  const minHireHours = Math.max(1, Math.ceil(Number(selectedVehicle?.publishedMinHours) || 3));
  // The hours chosen, never below that minimum (also covers a minimum raised after the customer started).
  const hireHours = Math.max(draft.hourlyHours || minHireHours, minHireHours);
  // The most luggage this vehicle takes, as set in Admin > Fleet (null = no limit). Counts never show or send more than that,
  // even if the customer picked a smaller vehicle after entering them.
  const maxLarge: number | null = selectedVehicle?.maxLargeSuitcases ?? null;
  const maxCabin: number | null = selectedVehicle?.maxCabinBags ?? null;
  const largeBags = maxLarge != null ? Math.min(draft.largeSuitcases, maxLarge) : draft.largeSuitcases;
  const cabinBagsCount = maxCabin != null ? Math.min(draft.cabinBags, maxCabin) : draft.cabinBags;

  // Fills the pickup address from where the phone is now.
  const [locating, setLocating] = useState(false);
  const useMyLocation = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Location permission needed', 'Allow location access to use your current location, or type the pickup address instead.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      let text = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
      try {
        const [g] = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
        if (g) {
          const line = [g.name && g.name !== g.street ? g.name : null, g.street, g.district, g.city || g.subregion, g.postalCode].filter(Boolean).join(', ');
          if (line) text = line;
        }
      } catch {
        /* keep the coordinates */
      }
      updateDraft({ pickupAddress: text });
    } catch {
      Alert.alert('Could not find your location', 'Check that location services are switched on, or type the pickup address instead.');
    } finally {
      setLocating(false);
    }
  };

  // Travelling as the lead passenger: the booker is the signed-in person, so their details fill in automatically.
  const fillFromAccount = () => {
    if (!user) return;
    updateDraft({ bookerName: user.fullName || '', bookerEmail: user.email || '', bookerPhone: (user as any).phone || '' });
  };
  useEffect(() => {
    if (!draftLoaded || !user || !draft.isPassengerBooker) return;
    const blank = !draft.bookerName.trim() || !draft.bookerEmail.trim() || !draft.bookerPhone.trim();
    if (blank) {
      updateDraft({
        bookerName: draft.bookerName.trim() || user.fullName || '',
        bookerEmail: draft.bookerEmail.trim() || user.email || '',
        bookerPhone: draft.bookerPhone.trim() || (user as any).phone || ''
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftLoaded, user, draft.isPassengerBooker]);

  // Validation before proceeding
  const validateStep = (currentStep: number): boolean => {
    setErrorMessage(null);

    if (currentStep === 1) {
      if (!draft.serviceType) {
        setErrorMessage('Please select a journey service type.');
        return false;
      }
      return true;
    }

    if (currentStep === 2) {
      if (draft.serviceType === 'airport-pickup' && !draft.airportPoint) {
        setErrorMessage('Please choose the arrival airport and terminal.');
        return false;
      }
      if (draft.serviceType === 'airport-dropoff' && !draft.airportPoint) {
        setErrorMessage('Please choose the departure airport and terminal.');
        return false;
      }
      if (!draft.pickupAddress.trim()) {
        setErrorMessage('Pickup address is required.');
        return false;
      }
      if (!draft.dropoffAddress.trim()) {
        setErrorMessage('Drop-off destination is required.');
        return false;
      }
      if (!draft.pickupDate || !draft.pickupTime) {
        setErrorMessage('Please specify pickup date and time in London / UK time.');
        return false;
      }
      {
        const [y, mo, d] = draft.pickupDate.split('-').map(Number);
        const [h, mi] = draft.pickupTime.split(':').map(Number);
        if (new Date(y, (mo || 1) - 1, d || 1, h || 0, mi || 0).getTime() < Date.now() - 5 * 60000) {
          setErrorMessage('The pickup date and time cannot be in the past.');
          return false;
        }
      }

      if (draft.returnJourney && draft.serviceType !== 'hourly-hire') {
        if (!draft.returnDate || !draft.returnTime) {
          setErrorMessage('Please choose the date and time for your return journey.');
          return false;
        }
        const [ry, rmo, rd] = draft.returnDate.split('-').map(Number);
        const [rh, rmi] = draft.returnTime.split(':').map(Number);
        const [py, pmo, pd] = draft.pickupDate.split('-').map(Number);
        const [ph, pmi] = draft.pickupTime.split(':').map(Number);
        if (new Date(ry, (rmo || 1) - 1, rd || 1, rh || 0, rmi || 0).getTime() <= new Date(py, (pmo || 1) - 1, pd || 1, ph || 0, pmi || 0).getTime()) {
          setErrorMessage('The return journey must be after your pickup.');
          return false;
        }
      }

      if (draft.serviceType === 'hourly-hire') {
        if (!draft.hourlyHours || draft.hourlyHours < minHireHours) {
          setErrorMessage(`Hourly hire requires a minimum of ${minHireHours} consecutive hours.`);
          return false;
        }
      }

      if (draft.serviceType === 'airport-pickup') {
        if (!draft.flightNumber.trim()) {
          setErrorMessage('Flight number is required for airport arrivals so dispatch can track inbound flight.');
          return false;
        }
      }

      if (draft.serviceType === 'airport-dropoff') {
        if (!draft.desiredAirportArrivalDateTime) {
          setErrorMessage('Please choose the time you want to arrive at the airport.');
          return false;
        }
      }

      return true;
    }

    if (currentStep === 3) {
      const verifiedCap = selectedVehicle.verifiedPassengerCapacity || 3;
      if (draft.passengers > verifiedCap) {
        setErrorMessage(
          `Selected ${selectedVehicle.displayName} has an approved passenger capacity of ${verifiedCap} guests. For ${draft.passengers} passengers, please select our Mercedes V-Class.`
        );
        return false;
      }
      if (maxLarge != null && draft.largeSuitcases > maxLarge) {
        setErrorMessage(`The ${selectedVehicle.displayName} takes up to ${maxLarge} large suitcases. Choose a larger vehicle or fewer suitcases.`);
        return false;
      }
      if (maxCabin != null && draft.cabinBags > maxCabin) {
        setErrorMessage(`The ${selectedVehicle.displayName} takes up to ${maxCabin} cabin bags. Choose a larger vehicle or fewer bags.`);
        return false;
      }
      return true;
    }

    if (currentStep === 4) {
      if (!draft.bookerName.trim()) {
        setErrorMessage('Booker contact name is required.');
        return false;
      }
      if (!draft.bookerEmail.trim() || !draft.bookerEmail.includes('@')) {
        setErrorMessage('A valid email address is required for dispatch confirmations.');
        return false;
      }
      if (!draft.bookerPhone.trim()) {
        setErrorMessage('Booker contact telephone number is required.');
        return false;
      }
      if (!draft.isPassengerBooker) {
        if (!draft.passengerName.trim() || !draft.passengerPhone.trim()) {
          setErrorMessage('Lead passenger name and phone number are required.');
          return false;
        }
      }
      if (!draft.termsAccepted) {
        setErrorMessage('You must review and accept the Terms & Conditions to submit.');
        return false;
      }
      return true;
    }

    return true;
  };

  // The services on offer for this kind of booking and airport (the server lists the ones that have a price at the airport).
  const airportCodeForServices = draft.airportPoint?.airportCode;
  useEffect(() => {
    api.getServiceOptions(airportCodeForServices, draft.serviceType).then((l) => setServiceOptions(Array.isArray(l) ? l : [])).catch(() => setServiceOptions([]));
  }, [airportCodeForServices, draft.serviceType]);
  const fitsGroup = (o: any) => o.minPassengers == null || ((draft.passengers || 1) >= o.minPassengers && (draft.passengers || 1) <= o.maxPassengers);
  const availableServices = serviceOptions.filter(
    (o) => (!o.serviceTypes?.length || o.serviceTypes.includes(draft.serviceType)) && (!o.airportCodes?.length || (!!draft.airportPoint && o.airportCodes.includes(draft.airportPoint.airportCode)))
  );
  const chosenServices = (draft.services || []).filter((c) => availableServices.some((o) => o.code === c && fitsGroup(o)));
  const setServiceQuantity = (code: string, n: number) => updateDraft({ serviceQuantities: { ...(draft.serviceQuantities || {}), [code]: Math.max(1, n) } });
  const toggleService = (code: string, on: boolean) =>
    updateDraft({ services: on ? Array.from(new Set([...(draft.services || []), code])) : (draft.services || []).filter((c) => c !== code) });

  // An address that only the airport point filled in is dropped when the service changes.
  const keepAddress = (a: string) => (a === HEATHROW_DEFAULT || a === draft.airportPoint?.address ? '' : a);

  // Choosing the airport point sets that end of the journey (arrivals: the pickup; departures: the drop-off).
  const pickAirport = (pick: AirportPick) => {
    if (draft.serviceType === 'airport-pickup') {
      updateDraft({ airportPoint: pick, pickupAddress: pick.address, arrivalAirport: pick.airportCode, terminal: pick.terminalName });
    } else {
      updateDraft({ airportPoint: pick, dropoffAddress: pick.address, departureAirport: pick.airportCode, terminal: pick.terminalName });
    }
  };

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((prev) => Math.min(prev + 1, 6));
    }
  };

  const handleBack = () => {
    setErrorMessage(null);
    setStep((prev) => Math.max(prev - 1, 1));
  };

  // What the fare service needs, or null until the journey is complete.
  const fareRequest = (() => {
    if (!draft.vehicleSlug) return null;
    const [y, mo, d] = (draft.pickupDate || '').split('-').map(Number);
    const [h, mi] = (draft.pickupTime || '10:00').split(':').map(Number);
    const when = y ? new Date(y, (mo || 1) - 1, d || 1, h || 0, mi || 0, 0) : null;
    const base: Record<string, any> = {
      vehicleSlug: draft.vehicleSlug,
      serviceType: draft.serviceType,
      pickupDateTime: when && !Number.isNaN(when.getTime()) ? when.toISOString() : undefined,
      extras: {
        childSeats: draft.childSeats || 0,
        services: chosenServices,
        serviceQuantities: draft.serviceQuantities || {},
        passengers: draft.passengers || 1,
        airportCode: draft.airportPoint?.airportCode
      }
    };
    if (draft.serviceType === 'hourly-hire') return { ...base, hours: hireHours };
    if (draft.pickupAddress.trim().length < 5 || draft.dropoffAddress.trim().length < 5) return null;
    const isReturn = !!draft.returnJourney;
    return {
      ...base,
      pickup: { address: draft.pickupAddress.trim() },
      dropoff: { address: draft.dropoffAddress.trim() },
      returnJourney: isReturn,
      returnTo: isReturn ? { address: (draft.returnAddress || draft.pickupAddress).trim() } : undefined
    };
  })();

  // What each vehicle would cost for this journey, VAT included, shown on the vehicle cards.
  const [vehiclePrices, setVehiclePrices] = useState<Record<string, number | null>>({});
  const [pricesBusy, setPricesBusy] = useState(false);
  const pricesKey = step === 3 && fareRequest ? JSON.stringify([{ ...fareRequest, vehicleSlug: '' }, vehicles.map((v) => v.slug)]) : '';
  useEffect(() => {
    if (!pricesKey || !fareRequest) { setVehiclePrices({}); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setPricesBusy(true);
      const entries = await Promise.all(vehicles.map(async (v) => {
        try {
          const reqHours = (fareRequest as Record<string, any>).hours;
          const hours = reqHours != null ? Math.max(Number(reqHours) || 0, Math.ceil(Number(v.publishedMinHours) || 0)) : undefined;
          const res = await api.quoteFare({ ...fareRequest, vehicleSlug: v.slug, ...(hours != null ? { hours } : {}) });
          return [v.slug, res?.available && res.totalPence > 0 ? (res.totalPence as number) : null] as const;
        } catch {
          return [v.slug, null] as const;
        }
      }));
      if (cancelled) return;
      setVehiclePrices(Object.fromEntries(entries));
      setPricesBusy(false);
    }, 500);
    return () => { cancelled = true; clearTimeout(t); setPricesBusy(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pricesKey]);

  const handleSubmitBooking = async () => {
    if (!validateStep(4)) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    // Generate client-side UUID idempotency key to prevent double submits
    const idempotencyKey = `mob-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    const pad = (n: number) => String(n).padStart(2, '0');
    const toLocalIso = (d: Date) =>
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

    const dateParts = (draft.pickupDate || '').split('-').map(Number);
    const timeParts = (draft.pickupTime || '10:00').split(':').map(Number);
    const pYear = dateParts[0] || new Date().getFullYear();
    const pMonth = (dateParts[1] || 1) - 1;
    const pDay = dateParts[2] || new Date().getDate();
    const pHour = timeParts[0] ?? 10;
    const pMin = timeParts[1] ?? 0;

    const pickupDateObj = new Date(pYear, pMonth, pDay, pHour, pMin, 0);
    const durationHours = draft.serviceType === 'hourly-hire' ? hireHours : 2;
    const dropoffDateObj = new Date(pickupDateObj.getTime() + durationHours * 3600000);

    const pickupDateTimeISO = toLocalIso(pickupDateObj);
    const requestedDropoffDateTimeISO = toLocalIso(dropoffDateObj);

    // Return journey: the passenger travels back too. The return leg ends at the pickup unless another place was entered.
    const isReturn = draft.returnJourney && draft.serviceType !== 'hourly-hire';
    const retParts = (draft.returnDate || '').split('-').map(Number);
    const retTime = (draft.returnTime || '14:00').split(':').map(Number);
    const returnDateTimeISO = isReturn ? toLocalIso(new Date(retParts[0], (retParts[1] || 1) - 1, retParts[2] || 1, retTime[0] ?? 14, retTime[1] ?? 0, 0)) : undefined;

    const dto: any = {
      vehicleSlug: draft.vehicleSlug,
      returnJourney: isReturn || undefined,
      returnAddress: isReturn ? (draft.returnAddress.trim() || draft.pickupAddress.trim()) : undefined,
      returnDateTime: returnDateTimeISO,
      serviceType: draft.serviceType,
      pickupAddress: draft.pickupAddress.trim(),
      dropoffAddress: draft.dropoffAddress.trim(),
      airportPointId: (draft.serviceType === 'airport-pickup' || draft.serviceType === 'airport-dropoff') && draft.airportPoint ? draft.airportPoint.pointId : undefined,
      pickupDateTime: pickupDateTimeISO,
      requestedDropoffDateTime: requestedDropoffDateTimeISO,
      passengers: draft.passengers,
      largeSuitcases: largeBags,
      cabinBags: cabinBagsCount,
      specialBaggageNotes: draft.specialBaggageNotes.trim() || undefined,
      bookerName: draft.bookerName.trim(),
      bookerEmail: draft.bookerEmail.trim(),
      bookerPhone: draft.bookerPhone.trim(),
      isPassengerBooker: draft.isPassengerBooker,
      passengerName: draft.isPassengerBooker ? undefined : draft.passengerName.trim(),
      passengerPhone: draft.isPassengerBooker ? undefined : draft.passengerPhone.trim(),
      journeyNotes: draft.journeyNotes.trim() || undefined,
      hourlyHours: draft.serviceType === 'hourly-hire' ? hireHours : undefined,
      termsAccepted: draft.termsAccepted,
      arrivalAirport:
        draft.serviceType === 'airport-pickup' ? draft.arrivalAirport : undefined,
      terminal:
        draft.serviceType === 'airport-pickup' || draft.serviceType === 'airport-dropoff'
          ? draft.terminal
          : undefined,
      flightNumber:
        draft.serviceType === 'airport-pickup' || draft.serviceType === 'airport-dropoff' ? draft.flightNumber.trim() : undefined,
      airline:
        draft.serviceType === 'airport-pickup' || draft.serviceType === 'airport-dropoff' ? draft.airline.trim() : undefined,
      flightDate:
        draft.serviceType === 'airport-pickup' ? draft.flightDate : undefined,
      scheduledFlightArrivalDateTime:
        draft.serviceType === 'airport-pickup' ? pickupDateTimeISO : undefined,
      requestedChauffeurPickupDateTime:
        draft.serviceType === 'airport-pickup'
          ? draft.requestedChauffeurPickupDateTime || pickupDateTimeISO
          : undefined,
      services: chosenServices,
      serviceQuantities: draft.serviceQuantities || {},
      childSeats: draft.childSeats || 0,
      signboardName:
        draft.serviceType === 'airport-pickup'
          ? draft.signboardName.trim() || draft.bookerName.trim()
          : undefined,
      departureAirport:
        draft.serviceType === 'airport-dropoff' ? draft.departureAirport : undefined,
      scheduledFlightDepartureDateTime:
        draft.serviceType === 'airport-dropoff' ? requestedDropoffDateTimeISO : undefined,
      desiredAirportArrivalDateTime:
        draft.serviceType === 'airport-dropoff'
          ? (() => {
              const m = /^(\d{1,2}):(\d{2})$/.exec(draft.desiredAirportArrivalDateTime || '');
              if (!m) return requestedDropoffDateTimeISO;
              const at = new Date(pYear, pMonth, pDay, Number(m[1]), Number(m[2]), 0);
              if (at.getTime() <= pickupDateObj.getTime()) at.setDate(at.getDate() + 1); // an earlier clock time means the next day
              return toLocalIso(at);
            })()
          : undefined
    };

    try {
      const res = await api.createBookingRequest(dto, idempotencyKey);
      // Clear draft on authoritative server persistence
      await bookingDraftStorage.clearDraft();

      // Record how they chose to pay (card opens Stripe's page, the link is emailed, cash is noted for the office).
      let payMessage = '';
      if (res.paymentToken) {
        try {
          const r = await api.choosePayment(res.paymentToken, payChoice);
          payMessage = r.message || '';
          if (payChoice === 'card') await Linking.openURL(`${WEB_BASE_URL}/pay/${res.paymentToken}`).catch(() => undefined);
        } catch {
          payMessage = 'Your request is in. You can pay from the link in your confirmation email.';
        }
      } else if (payChoice === 'card') {
        payMessage = 'We could not open the card payment page just now. Your request is saved and nothing has been charged. Our team will send you a payment link, or you can call us to pay.';
      }

      // Navigate to booking receipt screen
      router.replace({
        pathname: '/(customer)/receipt',
        params: {
          reference: res.reference,
          serviceType: draft.serviceType,
          vehicle: selectedVehicle.displayName,
          pickupAddress: draft.pickupAddress,
          dropoffAddress: draft.dropoffAddress,
          pickupDateTime: pickupDateTimeISO,
          fare: res.fare ? JSON.stringify(res.fare) : '',
          paymentToken: res.paymentToken || '',
          payChoice: res.paymentToken ? payChoice : '',
          payMessage
        }
      });
    } catch (err: any) {
      setErrorMessage(
        err.message || 'Failed to submit booking request. Your draft is safely saved.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!draftLoaded) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Reserve Transfer" subtitle="Loading booking engine..." />
        <View style={styles.loaderContainer}>
          <ActivityIndicator color={colors.gold} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Reserve Transfer"
        subtitle={`Step ${step} of 6: ${
          step === 1
            ? 'Service'
            : step === 2
            ? 'Itinerary & Schedule'
            : step === 3
            ? 'Vehicle & Load'
            : step === 4
            ? 'Passenger Contact'
            : step === 5
            ? 'Review'
            : 'Payment'
        }`}
        onBack={step > 1 ? handleBack : undefined}
      />

      {/* Step Progress Indicator */}
      <View style={styles.stepIndicatorRow}>
        {[1, 2, 3, 4, 5, 6].map((s) => (
          <View
            key={s}
            style={[
              styles.stepDot,
              s === step && styles.stepDotActive,
              s < step && styles.stepDotCompleted
            ]}
          />
        ))}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* ---------------- STEP 1: SERVICE TYPE ---------------- */}
        {step === 1 && (
          <View style={styles.sectionCard}>
            <Text style={styles.stepTitle}>Select Service Category</Text>
            <Text style={styles.stepSubtitle}>
              Guaranteed fixed-tier pricing, live flight tracking, or dedicated hourly hire.
            </Text>

            <TouchableOpacity
              style={[
                styles.serviceOption,
                draft.serviceType === 'point-to-point' && styles.serviceOptionSelected
              ]}
              onPress={() =>
                updateDraft({
                  serviceType: 'point-to-point',
                  airportPoint: null,
                  terminal: '',
                  pickupAddress: keepAddress(draft.pickupAddress),
                  dropoffAddress: keepAddress(draft.dropoffAddress)
                })
              }
            >
              <Text style={styles.serviceIcon}>📍</Text>
              <View style={styles.serviceTextCol}>
                <Text style={styles.serviceName}>Point-to-Point City Transfer</Text>
                <Text style={styles.serviceDesc}>
                  Direct travel between central London, airports, hotels, and UK addresses.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.serviceOption,
                draft.serviceType === 'airport-pickup' && styles.serviceOptionSelected
              ]}
              onPress={() =>
                updateDraft({
                  serviceType: 'airport-pickup',
                  airportPoint: null,
                  terminal: '',
                  pickupAddress: '',
                  dropoffAddress: keepAddress(draft.dropoffAddress)
                })
              }
            >
              <Text style={styles.serviceIcon}>🛬</Text>
              <View style={styles.serviceTextCol}>
                <Text style={styles.serviceName}>Airport Arrival & Meet & Greet</Text>
                <Text style={styles.serviceDesc}>
                  Live flight monitoring, terminal signboard, and 60 mins complimentary waiting.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.serviceOption,
                draft.serviceType === 'airport-dropoff' && styles.serviceOptionSelected
              ]}
              onPress={() =>
                updateDraft({
                  serviceType: 'airport-dropoff',
                  airportPoint: null,
                  terminal: '',
                  // Going to the airport: the pickup is wherever you are, so it starts blank.
                  pickupAddress: keepAddress(draft.pickupAddress),
                  dropoffAddress: ''
                })
              }
            >
              <Text style={styles.serviceIcon}>🛫</Text>
              <View style={styles.serviceTextCol}>
                <Text style={styles.serviceName}>Airport Departure Transfer</Text>
                <Text style={styles.serviceDesc}>
                  Scheduled departure arrival ensuring sufficient airline check-in buffers.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.serviceOption,
                draft.serviceType === 'hourly-hire' && styles.serviceOptionSelected
              ]}
              onPress={() =>
                updateDraft({
                  serviceType: 'hourly-hire',
                  airportPoint: null,
                  terminal: '',
                  pickupAddress: keepAddress(draft.pickupAddress),
                  dropoffAddress: keepAddress(draft.dropoffAddress)
                })
              }
            >
              <Text style={styles.serviceIcon}>⏱</Text>
              <View style={styles.serviceTextCol}>
                <Text style={styles.serviceName}>Hourly As-Directed Hire</Text>
                <Text style={styles.serviceDesc}>
                  Dedicated chauffeur & vehicle at your disposal. Minimum hours depend on the vehicle and are shown once you choose one.
                </Text>
              </View>
            </TouchableOpacity>

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <PrimaryButton title="CONTINUE TO SCHEDULE" onPress={handleNext} style={styles.nextBtn} />
          </View>
        )}

        {/* ---------------- STEP 2: SCHEDULE & ROUTE ---------------- */}
        {step === 2 && (
          <View style={styles.sectionCard}>
            <View style={styles.tzBadge}>
              <Text style={styles.tzText}>🕒 Operational Timezone: London, UK (Europe/London GMT/BST)</Text>
            </View>

            <Text style={styles.stepTitle}>Route & Timetable</Text>
            <Text style={styles.stepSubtitle}>
              Please provide precise UK pickup & destination details.
            </Text>

            {draft.serviceType === 'airport-pickup' ? (
              <AirportPicker kind="arrival_pickup" label="ARRIVAL AIRPORT AND TERMINAL (WHERE WE MEET YOU)" value={draft.airportPoint} onChange={pickAirport} />
            ) : (
              <>
                <Text style={styles.inputLabel}>PICKUP ADDRESS</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. The Dorchester, 53 Park Lane, London W1K 1QA"
                  placeholderTextColor={colors.textSecondary}
                  value={draft.pickupAddress}
                  onChangeText={(text) => updateDraft({ pickupAddress: text })}
                />
                <AddressSuggestions value={draft.pickupAddress} onPick={(a) => updateDraft({ pickupAddress: a })} />
                <TouchableOpacity style={styles.locBtn} onPress={useMyLocation} disabled={locating} accessibilityRole="button" accessibilityLabel="Use my current location as the pickup address">
                  {locating ? <ActivityIndicator color={colors.gold} size="small" /> : <Text style={styles.locBtnText}>📍 USE MY CURRENT LOCATION</Text>}
                </TouchableOpacity>
              </>
            )}

            {draft.serviceType === 'airport-dropoff' ? (
              <AirportPicker kind="departure_dropoff" label="DEPARTURE AIRPORT AND TERMINAL (WHERE WE DROP YOU)" value={draft.airportPoint} onChange={pickAirport} />
            ) : (
              <>
                <Text style={styles.inputLabel}>DROP-OFF DESTINATION</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. 100 Pall Mall, SW1Y 5NQ"
                  placeholderTextColor={colors.textSecondary}
                  value={draft.dropoffAddress}
                  onChangeText={(text) => updateDraft({ dropoffAddress: text })}
                />
                <AddressSuggestions value={draft.dropoffAddress} onPick={(a) => updateDraft({ dropoffAddress: a })} />
              </>
            )}

            {draft.serviceType !== 'hourly-hire' && (
              <View style={styles.subCard}>
                <View style={styles.switchRow}>
                  <View style={styles.switchTextCol}>
                    <Text style={styles.switchLabel}>Return journey</Text>
                    <Text style={styles.switchSub}>I will travel back too. Every mile is charged at the full rate, with no separate empty-return charge.</Text>
                  </View>
                  <Switch
                    value={!!draft.returnJourney}
                    onValueChange={(val) => updateDraft({ returnJourney: val, returnAddress: val ? draft.returnAddress || draft.pickupAddress : draft.returnAddress })}
                    trackColor={{ false: colors.charcoalSurface, true: colors.gold }}
                    thumbColor={colors.white}
                  />
                </View>
                {draft.returnJourney && (
                  <View>
                    <Text style={styles.inputLabel}>RETURN DROP-OFF (DEFAULTS TO YOUR PICKUP)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Where should we take you back to?"
                      placeholderTextColor={colors.textSecondary}
                      value={draft.returnAddress}
                      onChangeText={(text) => updateDraft({ returnAddress: text })}
                    />
                    <AddressSuggestions value={draft.returnAddress} onPick={(a) => updateDraft({ returnAddress: a })} />
                    <View style={styles.formRow}>
                      <View style={styles.halfCol}>
                        <Text style={styles.inputLabel}>RETURN DATE</Text>
                        <PickerField mode="date" value={draft.returnDate} minimumDate={new Date()} onChange={(v) => updateDraft({ returnDate: v })} accessibilityLabel="Choose the return date" />
                      </View>
                      <View style={styles.halfCol}>
                        <Text style={styles.inputLabel}>RETURN TIME (LONDON)</Text>
                        <PickerField mode="time" value={draft.returnTime} onChange={(v) => updateDraft({ returnTime: v })} accessibilityLabel="Choose the return time" />
                      </View>
                    </View>
                  </View>
                )}
              </View>
            )}

            <View style={styles.formRow}>
              <View style={styles.halfCol}>
                <Text style={styles.inputLabel}>PICKUP DATE</Text>
                <PickerField mode="date" value={draft.pickupDate} minimumDate={new Date()} onChange={(v) => updateDraft({ pickupDate: v })} accessibilityLabel="Choose the pickup date" />
              </View>
              <View style={styles.halfCol}>
                <Text style={styles.inputLabel}>PICKUP TIME (LONDON)</Text>
                <PickerField mode="time" value={draft.pickupTime} onChange={(v) => updateDraft({ pickupTime: v })} accessibilityLabel="Choose the pickup time" />
              </View>
            </View>

            {/* Hourly hire minimum notice */}
            {draft.serviceType === 'hourly-hire' && (
              <View style={styles.subCard}>
                <Text style={styles.subCardTitle}>⏱ AS-DIRECTED HIRE DURATION</Text>
                <Text style={styles.subCardDesc}>
                  {`Minimum ${minHireHours} hours; each hour includes 10 miles.`}
                </Text>
                <View style={styles.counterRow}>
                  <TouchableOpacity
                    style={styles.counterBtn}
                    onPress={() =>
                      updateDraft({ hourlyHours: Math.max(minHireHours, hireHours - 1) })
                    }
                  >
                    <Text style={styles.counterBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.counterValue}>{hireHours} Hours</Text>
                  <TouchableOpacity
                    style={styles.counterBtn}
                    onPress={() =>
                      updateDraft({ hourlyHours: Math.min(24, hireHours + 1) })
                    }
                  >
                    <Text style={styles.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* Airport Arrival specifics */}
            {draft.serviceType === 'airport-pickup' && (
              <View style={styles.subCard}>
                <Text style={styles.subCardTitle}>🛬 AIRPORT ARRIVAL & FLIGHT DETAILS</Text>
                <Text style={styles.subCardDesc}>
                  Our dispatch system monitors live radar to adjust your chauffeur's arrival.
                </Text>

                <View style={styles.formRow}>
                  <View style={styles.halfCol}>
                    <Text style={styles.inputLabel}>AIRLINE</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. British Airways"
                      placeholderTextColor={colors.textSecondary}
                      value={draft.airline}
                      onChangeText={(text) => updateDraft({ airline: text })}
                    />
                  </View>
                  <View style={styles.halfCol}>
                    <Text style={styles.inputLabel}>FLIGHT NUMBER</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. BA 178"
                      placeholderTextColor={colors.textSecondary}
                      value={draft.flightNumber}
                      onChangeText={(text) => updateDraft({ flightNumber: text })}
                    />
                  </View>
                </View>

                <Text style={styles.inputLabel}>SIGNBOARD NAME (MEET & GREET)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. MR. M. JASWAL"
                  placeholderTextColor={colors.textSecondary}
                  value={draft.signboardName}
                  onChangeText={(text) => updateDraft({ signboardName: text })}
                />
              </View>
            )}

            {/* Airport Departure specifics */}
            {draft.serviceType === 'airport-dropoff' && (
              <View style={styles.subCard}>
                <Text style={styles.subCardTitle}>🛫 FLIGHT DEPARTURE TIMING</Text>
                <Text style={styles.subCardDesc}>
                  We recommend arriving at the airport 2-3 hours prior to long-haul departures.
                </Text>

                <View style={styles.formRow}>
                  <View style={styles.halfCol}>
                    <Text style={styles.inputLabel}>AIRLINE</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. Virgin Atlantic"
                      placeholderTextColor={colors.textSecondary}
                      value={draft.airline}
                      onChangeText={(text) => updateDraft({ airline: text })}
                    />
                  </View>
                  <View style={styles.halfCol}>
                    <Text style={styles.inputLabel}>FLIGHT NUMBER</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="e.g. VS 10"
                      placeholderTextColor={colors.textSecondary}
                      value={draft.flightNumber}
                      onChangeText={(text) => updateDraft({ flightNumber: text })}
                    />
                  </View>
                </View>

                <Text style={styles.inputLabel}>DESIRED AIRPORT ARRIVAL TIME</Text>
                <PickerField mode="time" value={draft.desiredAirportArrivalDateTime} placeholder="Choose a time" onChange={(v) => updateDraft({ desiredAirportArrivalDateTime: v })} accessibilityLabel="Choose when you want to arrive at the airport" />
              </View>
            )}

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <PrimaryButton title="CONTINUE TO VEHICLE SELECTION" onPress={handleNext} style={styles.nextBtn} />
          </View>
        )}

        {/* ---------------- STEP 3: VEHICLE & CAPACITY ---------------- */}
        {step === 3 && (
          <View style={styles.sectionCard}>
            <Text style={styles.stepTitle}>Select Fleet Model & Capacity</Text>
            <Text style={styles.stepSubtitle}>
              Strict verified passenger & luggage capacities are enforced for executive safety.
            </Text>

            {vehicles.map((v) => {
              const isSelected = draft.vehicleSlug === v.slug;
              const cap = v.verifiedPassengerCapacity || 3;
              // Luggage this vehicle takes, as set in Admin > Fleet; the descriptive label if no limit is set.
              const luggage =
                v.maxLargeSuitcases != null
                  ? `${v.maxLargeSuitcases} large suitcase${v.maxLargeSuitcases === 1 ? '' : 's'}${v.maxCabinBags != null ? ` · ${v.maxCabinBags} cabin` : ''}`
                  : v.publishedBagLabel;
              const price = vehiclePrices[v.slug];
              const highlights = (v.features || []).slice(0, 3);
              return (
                <TouchableOpacity
                  key={v.id}
                  style={[styles.vcCard, isSelected && styles.vcCardSelected]}
                  onPress={() => updateDraft({ vehicleSlug: v.slug })}
                  activeOpacity={0.9}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${v.displayName}, up to ${cap} passengers${price ? `, ${gbpFromPence(price)} including VAT` : ''}`}
                >
                  <Text style={styles.vcCategory}>{v.category.toUpperCase()}</Text>
                  <Text style={styles.vcName}>{v.displayName.toUpperCase()}</Text>
                  <View style={styles.vcSpecs}>
                    <Text style={styles.vcSpec}>👥 Up to {cap} passengers</Text>
                    {!!luggage && <Text style={styles.vcSpec}>🧳 {luggage}</Text>}
                    {draft.serviceType === 'hourly-hire' && !!v.publishedMinHours && <Text style={styles.vcSpec}>⏱ Minimum {v.publishedMinHours} hours</Text>}
                  </View>

                  {hasVehicleImage(v.slug, v.publicImagePath) && (
                    <View style={styles.vcImageWrap}>
                      <VehicleImage slug={v.slug} imagePath={v.publicImagePath} style={styles.vcImage} resizeMode="cover" />
                    </View>
                  )}

                  {highlights.length > 0 && (
                    <View style={styles.vcFeatures}>
                      {highlights.map((f) => (
                        <View key={f} style={styles.vcFeatureRow}>
                          <Text style={styles.vcTick}>✓</Text>
                          <Text style={styles.vcFeatureText}>{f}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  <View style={styles.vcPanel}>
                    {price != null ? (
                      <View style={styles.vcPriceBlock}>
                        <Text style={styles.vcPriceCaption}>YOUR JOURNEY PRICE</Text>
                        <Text style={styles.vcPrice}>{gbpFromPence(price)}</Text>
                        <Text style={styles.vcVat}>including VAT</Text>
                      </View>
                    ) : (
                      <Text style={[styles.vcPriceCaption, { flex: 1, textAlign: 'left' }]}>{pricesBusy ? 'CALCULATING PRICE…' : 'PRICE SHOWN ONCE YOUR JOURNEY IS ENTERED'}</Text>
                    )}
                    <View style={[styles.vcSelectBtn, isSelected && styles.vcSelectBtnOn]}>
                      <Text style={[styles.vcSelectText, isSelected && styles.vcSelectTextOn]} numberOfLines={1}>{isSelected ? 'SELECTED ✓' : 'SELECT →'}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}

            {/* Load Counters */}
            <View style={styles.subCard}>
              <Text style={styles.subCardTitle}>PASSENGERS & LUGGAGE LOAD</Text>

              {/* Passenger counter */}
              <View style={styles.loadRow}>
                <View style={styles.loadLabelGroup}>
                  <Text style={styles.loadLabel}>Total Passengers</Text>
                  <Text style={styles.loadSub}>Max approved: {selectedVehicle.verifiedPassengerCapacity} guests</Text>
                </View>
                <View style={styles.counterRowSmall}>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ passengers: Math.max(1, draft.passengers - 1) })}
                  >
                    <Text style={styles.counterBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.counterValueSmall}>{draft.passengers}</Text>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ passengers: Math.min(selectedVehicle.verifiedPassengerCapacity || 16, draft.passengers + 1) })}
                  >
                    <Text style={styles.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Large Suitcases */}
              <View style={styles.loadRow}>
                <View style={styles.loadLabelGroup}>
                  <Text style={styles.loadLabel}>Large Suitcases (Check-in)</Text>
                  <Text style={styles.loadSub}>{maxLarge != null ? `Up to ${maxLarge} in this vehicle` : 'Standard 23kg-32kg luggage'}</Text>
                </View>
                <View style={styles.counterRowSmall}>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ largeSuitcases: Math.max(0, largeBags - 1) })}
                  >
                    <Text style={styles.counterBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.counterValueSmall}>{largeBags}</Text>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ largeSuitcases: maxLarge != null ? Math.min(maxLarge, largeBags + 1) : largeBags + 1 })}
                  >
                    <Text style={styles.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Cabin Bags */}
              <View style={styles.loadRow}>
                <View style={styles.loadLabelGroup}>
                  <Text style={styles.loadLabel}>Cabin / Hand Luggage</Text>
                  <Text style={styles.loadSub}>{maxCabin != null ? `Up to ${maxCabin} in this vehicle` : 'Wheeled cabin bags or briefcases'}</Text>
                </View>
                <View style={styles.counterRowSmall}>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ cabinBags: Math.max(0, cabinBagsCount - 1) })}
                  >
                    <Text style={styles.counterBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.counterValueSmall}>{cabinBagsCount}</Text>
                  <TouchableOpacity
                    style={styles.counterBtnSmall}
                    onPress={() => updateDraft({ cabinBags: maxCabin != null ? Math.min(maxCabin, cabinBagsCount + 1) : cabinBagsCount + 1 })}
                  >
                    <Text style={styles.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Child seats: any booking */}
              <View style={styles.loadRow}>
                <View style={styles.loadLabelGroup}>
                  <Text style={styles.loadLabel}>Child Seats</Text>
                  <Text style={styles.loadSub}>Up to 2. Added to your fare</Text>
                </View>
                <View style={styles.counterRowSmall}>
                  <TouchableOpacity style={styles.counterBtnSmall} onPress={() => updateDraft({ childSeats: Math.max(0, (draft.childSeats || 0) - 1) })}>
                    <Text style={styles.counterBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.counterValueSmall}>{draft.childSeats || 0}</Text>
                  <TouchableOpacity style={styles.counterBtnSmall} onPress={() => updateDraft({ childSeats: Math.min(2, (draft.childSeats || 0) + 1) })}>
                    <Text style={styles.counterBtnText}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {availableServices.length > 0 && (
                <>
                  <Text style={styles.loadSub}>Services at the airport are charged after your journey, with VAT shown separately. They are not in the fare below.</Text>
                  {availableServices.map((o: any) => (
                    <View key={o.code}>
                      <View style={styles.switchRow}>
                        <View style={styles.switchTextCol}>
                          <Text style={styles.switchLabel}>{o.name}</Text>
                          <Text style={styles.switchSub}>{o.summary || `£${(o.amountPence / 100).toFixed(2)}${o.perPassenger ? ' per passenger' : ''} + VAT`}{o.description ? `. ${o.description}` : ''}</Text>
                          {!fitsGroup(o) ? <Text style={[styles.switchSub, { color: '#F59E0B' }]}>For groups of {o.minPassengers} to {o.maxPassengers} passengers only. Please contact us for a different group size.</Text> : null}
                        </View>
                        <Switch disabled={!fitsGroup(o)} value={chosenServices.includes(o.code)} onValueChange={(val) => toggleService(o.code, val)} trackColor={{ false: colors.charcoalSurface, true: colors.gold }} thumbColor={colors.white} />
                      </View>
                      {chosenServices.includes(o.code) && o.perUnit ? (
                        <View style={styles.loadRow}>
                          <View style={styles.loadLabelGroup}>
                            <Text style={styles.loadLabel}>How many {o.unitLabel || 'units'}?</Text>
                            <Text style={styles.loadSub}>Up to {o.maxQuantity}</Text>
                          </View>
                          <View style={styles.counterRowSmall}>
                            <TouchableOpacity style={styles.counterBtnSmall} onPress={() => setServiceQuantity(o.code, ((draft.serviceQuantities || {})[o.code] || 1) - 1)}><Text style={styles.counterBtnText}>-</Text></TouchableOpacity>
                            <Text style={styles.counterValueSmall}>{(draft.serviceQuantities || {})[o.code] || 1}</Text>
                            <TouchableOpacity style={styles.counterBtnSmall} onPress={() => setServiceQuantity(o.code, Math.min(o.maxQuantity, ((draft.serviceQuantities || {})[o.code] || 1) + 1))}><Text style={styles.counterBtnText}>+</Text></TouchableOpacity>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  ))}
                </>
              )}

              <Text style={styles.inputLabel}>SPECIAL LUGGAGE OR PRINTS (OPTIONAL)</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. Golf clubs, folding wheelchair"
                placeholderTextColor={colors.textSecondary}
                value={draft.specialBaggageNotes}
                onChangeText={(text) => updateDraft({ specialBaggageNotes: text })}
              />
            </View>

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <FareCard request={fareRequest} showNotice hourly={draft.serviceType === 'hourly-hire'} />
            <PrimaryButton title="CONTINUE TO CONTACT DETAILS" onPress={handleNext} style={styles.nextBtn} />
          </View>
        )}

        {/* ---------------- STEP 4: CONTACT & GUEST DETAILS ---------------- */}
        {step === 4 && (
          <View style={styles.sectionCard}>
            <Text style={styles.stepTitle}>Booker & Passenger Information</Text>
            <Text style={styles.stepSubtitle}>
              Who will receive the itinerary dispatch updates and quotation?
            </Text>

            <Text style={styles.inputLabel}>BOOKER FULL NAME</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Alexander Hamilton"
              placeholderTextColor={colors.textSecondary}
              value={draft.bookerName}
              onChangeText={(text) => updateDraft({ bookerName: text })}
            />

            <Text style={styles.inputLabel}>BOOKER EMAIL</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. alexander@example.com"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              keyboardType="email-address"
              value={draft.bookerEmail}
              onChangeText={(text) => updateDraft({ bookerEmail: text })}
            />

            <Text style={styles.inputLabel}>BOOKER PHONE</Text>
            <TextInput
              style={styles.input}
              placeholder="+44 7700 900077"
              placeholderTextColor={colors.textSecondary}
              keyboardType="phone-pad"
              value={draft.bookerPhone}
              onChangeText={(text) => updateDraft({ bookerPhone: text })}
            />

            {/* Booker is Passenger switch */}
            <View style={styles.switchRow}>
              <View style={styles.switchTextCol}>
                <Text style={styles.switchLabel}>I am traveling as lead passenger</Text>
                <Text style={styles.switchSub}>Turn off if booking on behalf of an executive, client, or guest</Text>
              </View>
              <Switch
                value={draft.isPassengerBooker}
                onValueChange={(val) => {
                  updateDraft({ isPassengerBooker: val });
                  if (val) fillFromAccount();
                }}
                trackColor={{ false: colors.charcoalSurface, true: colors.gold }}
                thumbColor={colors.white}
              />
            </View>

            {!draft.isPassengerBooker && (
              <View style={styles.subCard}>
                <Text style={styles.subCardTitle}>LEAD PASSENGER DETAILS</Text>
                <Text style={styles.inputLabel}>PASSENGER FULL NAME</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Lord Sterling"
                  placeholderTextColor={colors.textSecondary}
                  value={draft.passengerName}
                  onChangeText={(text) => updateDraft({ passengerName: text })}
                />
                <Text style={styles.inputLabel}>PASSENGER PHONE</Text>
                <TextInput
                  style={styles.input}
                  placeholder="+44 7911 123456"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="phone-pad"
                  value={draft.passengerPhone}
                  onChangeText={(text) => updateDraft({ passengerPhone: text })}
                />
              </View>
            )}

            <Text style={styles.inputLabel}>SPECIAL INSTRUCTIONS / NOTES (OPTIONAL)</Text>
            <TextInput
              style={[styles.input, { height: 80 }]}
              placeholder="e.g. Bottled sparkling water, quiet journey, rear seat privacy"
              placeholderTextColor={colors.textSecondary}
              multiline
              value={draft.journeyNotes}
              onChangeText={(text) => updateDraft({ journeyNotes: text })}
            />

            {/* Terms checkbox */}
            <TouchableOpacity
              style={styles.termsRow}
              onPress={() => updateDraft({ termsAccepted: !draft.termsAccepted })}
            >
              <View style={[styles.checkbox, draft.termsAccepted && styles.checkboxActive]}>
                {draft.termsAccepted && <Text style={styles.checkboxCheck}>✓</Text>}
              </View>
              <Text style={styles.termsText}>
                I accept Comfort Chauffeurs Terms of Service, Cancellation Policy, and agree that submissions require dispatch quotation before confirmation.
              </Text>
            </TouchableOpacity>

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <PrimaryButton title="REVIEW JOURNEY SPECIFICATION" onPress={handleNext} style={styles.nextBtn} />
          </View>
        )}

        {/* ---------------- STEP 5: REVIEW & SUBMIT ---------------- */}
        {step === 5 && (
          <View style={styles.sectionCard}>
            <Text style={styles.stepTitle}>Review & Submit Request</Text>
            <Text style={styles.stepSubtitle}>
              Please verify your journey details before sending to dispatch.
            </Text>

            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>Service</Text>
                <Text style={styles.sumVal}>{draft.serviceType.replace(/[-_]/g, ' ').toUpperCase()}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>Vehicle</Text>
                <Text style={styles.sumVal}>{selectedVehicle.displayName}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>Pickup Time</Text>
                <Text style={styles.sumVal}>
                  {draft.pickupDate} at {draft.pickupTime} (London)
                </Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>From</Text>
                <Text style={styles.sumVal}>{draft.pickupAddress}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>To</Text>
                <Text style={styles.sumVal}>{draft.dropoffAddress}</Text>
              </View>

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>Party</Text>
                <Text style={styles.sumVal}>
                  {draft.passengers} Passengers · {largeBags} Bags · {cabinBagsCount} Cabin
                </Text>
              </View>

              {draft.serviceType === 'airport-pickup' && draft.flightNumber ? (
                <View style={styles.summaryRow}>
                  <Text style={styles.sumKey}>Flight</Text>
                  <Text style={styles.sumVal}>
                    {draft.airline} {draft.flightNumber} ({draft.terminal})
                  </Text>
                </View>
              ) : null}

              <View style={styles.summaryRow}>
                <Text style={styles.sumKey}>Booker</Text>
                <Text style={styles.sumVal}>
                  {draft.bookerName} ({draft.bookerPhone})
                </Text>
              </View>
            </View>

            {/* The fare, with VAT on its own line */}
            <FareCard request={fareRequest} showNotice hourly={draft.serviceType === 'hourly-hire'} />

            {/* Commercial notice */}
            <View style={styles.commercialNotice}>
              <Text style={styles.commercialTitle}>ℹ️ FORMAL BOOKING REQUEST</Text>
              <Text style={styles.commercialBody}>
                Submitting creates a registered booking reference in our operations schedule. You can pay the fare shown as soon as you submit, or later. Our team reviews your itinerary and confirms availability.
              </Text>
            </View>

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <PrimaryButton
              title="CONTINUE TO PAYMENT"
              onPress={() => setStep(6)}
              style={styles.submitBtn}
            />

            <SecondaryButton
              title="EDIT DETAILS"
              onPress={() => setStep(1)}
              style={styles.editBtn}
            />
          </View>
        )}

        {/* ---------------- STEP 6: PAYMENT ---------------- */}
        {step === 6 && (
          <View style={styles.sectionCard}>
            <Text style={styles.stepTitle}>Payment</Text>
            <Text style={styles.stepSubtitle}>
              Choose how you would like to pay the fare. Nothing is charged until you pay: choosing only tells us what to expect. Waiting time, parking, tolls and other charges that apply after your journey are added later.
            </Text>

            <FareCard request={fareRequest} hourly={draft.serviceType === 'hourly-hire'} />

            {([
              ['card', '💳', 'Pay by card now', 'Visa, Mastercard or debit card on a secure Stripe page, opened as soon as you send the request.'],
              ['link', '✉️', 'Email me a payment link', `We email a secure link to ${draft.bookerEmail || 'you'}. Pay when ready, or forward it to whoever is paying.`],
              ['cash', '💷', 'I will pay cash', 'To your chauffeur or at our office. We record it when it is received.'],
              ['later', '🕓', 'Pay later', 'Use the payment link in your confirmation email, or pay from My Journeys.']
            ] as const).map(([value, icon, title, hint]) => (
              <TouchableOpacity
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ selected: payChoice === value }}
                style={[styles.serviceOption, payChoice === value && styles.serviceOptionSelected]}
                onPress={() => setPayChoice(value)}
              >
                <Text style={styles.serviceIcon}>{icon}</Text>
                <View style={styles.serviceTextCol}>
                  <Text style={styles.serviceName}>{title}</Text>
                  <Text style={styles.serviceDesc}>{hint}</Text>
                </View>
              </TouchableOpacity>
            ))}

            {!!errorMessage && (
              <View style={styles.errorBanner} accessibilityRole="alert">
                <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
              </View>
            )}
            <PrimaryButton
              title={isSubmitting ? 'TRANSMITTING TO DISPATCH...' : payChoice === 'card' ? 'SEND REQUEST & PAY BY CARD' : 'CONFIRM & SUBMIT REQUEST'}
              onPress={handleSubmitBooking}
              disabled={isSubmitting}
              style={styles.submitBtn}
            />

            <SecondaryButton
              title="BACK TO REVIEW"
              onPress={() => setStep(5)}
              style={styles.editBtn}
            />
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    backgroundColor: colors.charcoalSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  stepDot: {
    width: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.charcoalBorder
  },
  stepDotActive: {
    backgroundColor: colors.gold,
    width: 36
  },
  stepDotCompleted: {
    backgroundColor: colors.goldMuted
  },
  // Narrow side margins so every booking step uses most of the screen width.
  content: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxxl
  },
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderColor: colors.error,
    borderWidth: 1,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.xs
  },
  errorBannerText: {
    color: '#F87171',
    fontSize: typography.fontSize.sm,
    fontWeight: '600'
  },
  sectionCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md
  },
  stepTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  stepSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    lineHeight: 20,
    marginBottom: spacing.lg
  },
  serviceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginBottom: spacing.md
  },
  serviceOptionSelected: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.08)'
  },
  serviceIcon: {
    fontSize: 26,
    marginRight: spacing.md
  },
  serviceTextCol: {
    flex: 1
  },
  serviceName: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  serviceDesc: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: 2,
    lineHeight: 16
  },
  tzBadge: {
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginBottom: spacing.md
  },
  tzText: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    textAlign: 'center'
  },
  inputLabel: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: spacing.sm,
    marginBottom: 4
  },
  input: {
    backgroundColor: colors.charcoalSurface,
    borderColor: colors.charcoalBorder,
    borderWidth: 1,
    borderRadius: layout.inputBorderRadius,
    color: colors.white,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: typography.fontSize.body,
    marginBottom: spacing.sm
  },
  formRow: {
    flexDirection: 'row',
    gap: spacing.md
  },
  halfCol: {
    flex: 1
  },
  subCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.md
  },
  subCardTitle: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4
  },
  subCardDesc: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginBottom: spacing.md
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg
  },
  counterBtn: {
    width: 44,
    height: 44,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  counterBtnText: {
    color: colors.gold,
    fontSize: 22,
    fontWeight: '700'
  },
  counterValue: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 18,
    fontWeight: '700'
  },
  vcCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  vcCardSelected: { borderColor: colors.gold, backgroundColor: 'rgba(215, 182, 93, 0.07)' },
  vcCategory: { color: colors.gold, fontSize: 10.5, fontWeight: '700', letterSpacing: 2 },
  vcName: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 19, fontWeight: '700', letterSpacing: 1, marginTop: 4 },
  vcSpecs: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, marginTop: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  vcSpec: { color: colors.textSecondary, fontSize: 12 },
  vcImageWrap: { width: '100%', aspectRatio: 800 / 402, marginTop: 10, borderRadius: 8, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  vcImage: { width: '100%', height: '100%' },
  vcFeatures: { marginTop: 8, gap: 4 },
  vcFeatureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  vcTick: { color: colors.gold, fontSize: 13, fontWeight: '800', lineHeight: 18 },
  vcFeatureText: { flex: 1, color: colors.white, fontSize: 12.5, lineHeight: 18 },
  vcPanel: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(215, 182, 93, 0.35)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  vcPriceBlock: { alignItems: 'flex-start' },
  vcPriceCaption: { color: colors.textSecondary, fontSize: 10, letterSpacing: 1.6, textAlign: 'center' },
  vcPrice: { color: colors.white, fontFamily: typography.fontFamily.serif, fontSize: 24, fontWeight: '700', marginTop: 2 },
  vcVat: { color: colors.textSecondary, fontSize: 11 },
  vcSelectBtn: { minWidth: 118, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1.5, borderColor: colors.gold },
  vcSelectBtnOn: { backgroundColor: colors.gold },
  vcSelectText: { color: colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  vcSelectTextOn: { color: '#0E1215' },
  vehicleOption: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.charcoalBorder,
    overflow: 'hidden',
    marginBottom: spacing.md
  },
  vehicleOptionSelected: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.08)'
  },
  vehImageWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#0E1215',
    alignItems: 'center',
    justifyContent: 'center'
  },
  vehImage: { width: '100%', height: '100%' },
  vehImagePlaceholder: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 2 },
  vehCheck: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.8)',
    backgroundColor: 'rgba(14,18,21,0.45)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  vehCheckOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  vehCheckMark: { color: '#192026', fontSize: 15, fontWeight: '900', lineHeight: 18 },
  vehInfo: { padding: spacing.md },
  vehHeader: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    marginBottom: 6
  },
  vehName: {
    flexShrink: 1,
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: 18,
    fontWeight: '700'
  },
  vehCategory: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  specBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: 8
  },
  specBadge: {
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: colors.charcoalCard,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  specBadgeText: {
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600'
  },
  specBadgeGold: {
    maxWidth: '100%',
    backgroundColor: 'rgba(215, 182, 93, 0.15)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.gold
  },
  specBadgeGoldText: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700'
  },
  locBtn: {
    alignSelf: 'flex-start',
    marginTop: -spacing.xs,
    marginBottom: spacing.sm,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 6,
    minHeight: 36,
    justifyContent: 'center'
  },
  locBtnText: { color: colors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  vehDesc: {
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 16
  },
  loadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  loadLabelGroup: {
    flex: 1
  },
  loadLabel: {
    color: colors.white,
    fontSize: typography.fontSize.sm,
    fontWeight: '700'
  },
  loadSub: {
    color: colors.textSecondary,
    fontSize: 11
  },
  counterRowSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  counterBtnSmall: {
    width: 32,
    height: 32,
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center'
  },
  counterValueSmall: {
    color: colors.white,
    fontSize: typography.fontSize.body,
    fontWeight: '700',
    minWidth: 20,
    textAlign: 'center'
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: spacing.md,
    backgroundColor: colors.charcoalSurface,
    padding: spacing.md,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  switchTextCol: {
    flex: 1,
    marginRight: spacing.md
  },
  switchLabel: {
    color: colors.white,
    fontSize: typography.fontSize.sm,
    fontWeight: '700'
  },
  switchSub: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: spacing.md,
    marginBottom: spacing.lg
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.charcoalSurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.sm,
    marginTop: 2
  },
  checkboxActive: {
    backgroundColor: colors.gold
  },
  checkboxCheck: {
    color: colors.charcoal,
    fontWeight: '900',
    fontSize: 14
  },
  termsText: {
    flex: 1,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16
  },
  summaryCard: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)'
  },
  sumKey: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  sumVal: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    maxWidth: '65%',
    textAlign: 'right'
  },
  commercialNotice: {
    backgroundColor: 'rgba(215, 182, 93, 0.08)',
    borderColor: colors.goldBorder,
    borderWidth: 1,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  commercialTitle: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4
  },
  commercialBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  nextBtn: {
    marginTop: spacing.md,
    width: '100%'
  },
  submitBtn: {
    width: '100%',
    marginBottom: spacing.sm
  },
  editBtn: {
    width: '100%'
  }
});
