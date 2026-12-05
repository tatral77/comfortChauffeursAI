import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Alert,
  Keyboard,
  TouchableWithoutFeedback,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollViewInstance
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../../src/theme/tokens';
import { BrandHeader } from '../../../src/components/BrandHeader';
import { StatusChip } from '../../../src/components/StatusChip';
import { PrimaryButton } from '../../../src/components/PrimaryButton';
import { SecondaryButton } from '../../../src/components/SecondaryButton';
import { ItineraryTimeline } from '../../../src/components/ItineraryTimeline';
import { api } from '../../../src/api/client';
import { RideReviewCard } from '../../../src/components/RideReviewCard';
import { ChatLink } from '../../../src/components/ChatLink';
import { LiveTracking } from '../../../src/components/LiveTracking';
import { bookingDraftStorage } from '../../../src/storage/bookingDraft';
import { useNotifications } from '../../../src/notifications/NotificationContext';
import { WEB_BASE_URL, gbp } from '../../../src/components/FareCard';
import { AddVehicleForm } from '../../../src/components/AddVehicleForm';

export default function TripDetailsScreen() {
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const params = useLocalSearchParams();
  const reference = params.reference as string;
  const { triggerPushAlert } = useNotifications();

  const [booking, setBooking] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The fare, charges added after the trip, and what is still to pay.
  const [charges, setCharges] = useState<any>(null);
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [paying, setPaying] = useState(false);
  const tick = useRef(0);

  // Messaging state
  const [msgInput, setMsgInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Change request modal
  const [showChangeModal, setShowChangeModal] = useState(false);
  const [changeType, setChangeType] = useState('schedule_time');
  const [changeDetails, setChangeDetails] = useState('');
  const [submittingChange, setSubmittingChange] = useState(false);
  const [changeSuccess, setChangeSuccess] = useState<string | null>(null);

  // Cancellation modal
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!reference) return;
    try {
      setError(null);
      const bData = await api.getCustomerBooking(reference);
      setBooking(bData);
      api.getBookingCharges(reference).then(setCharges).catch(() => undefined);

      if (bData?.id) {
        try {
          const msgs = await api.getBookingMessages(bData.id);
          if (Array.isArray(msgs)) setMessages(msgs);
        } catch {}
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load booking details.');
    } finally {
      setLoading(false);
    }
  }, [reference]);

  useEffect(() => {
    loadData();

    // Live background polling (every 3 seconds) for live communications & notes
    const interval = setInterval(async () => {
      if (!reference) return;
      try {
        const bData = await api.getCustomerBooking(reference);
        // Charges change rarely: look again about every 15 seconds.
        if (++tick.current % 5 === 0) api.getBookingCharges(reference).then(setCharges).catch(() => undefined);
        if (bData) {
          setBooking(bData);
          if (bData.id) {
            const msgs = await api.getBookingMessages(bData.id);
            if (Array.isArray(msgs)) {
              setMessages((prev) => {
                if (msgs.length > prev.length) {
                  // A new message has arrived!
                  const newest = msgs[msgs.length - 1];
                  if (newest && newest.senderName !== bData.bookerName) {
                    triggerPushAlert(
                      `New Message [${reference}]`,
                      `${newest.senderName}: ${newest.message}`,
                      { reference }
                    ).catch(() => {});
                  }
                  return msgs;
                }
                return prev;
              });
            }
          }
        }
      } catch {
        // Silently ignore background polling errors
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [reference, loadData, triggerPushAlert]);

  // Handle send message
  const handleSendMessage = async () => {
    Keyboard.dismiss();
    if (!msgInput.trim() || !booking?.id) return;
    setSendingMsg(true);
    try {
      const created = await api.sendBookingMessage(booking.id, msgInput.trim());
      setMessages((prev) => [...prev, created]);
      setMsgInput('');
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  // Pay what is still owed on the booking on the hosted payment page.
  const handlePay = async () => {
    setPaying(true);
    try {
      const link = await api.payBookingCharges(reference);
      await Linking.openURL(`${WEB_BASE_URL}/pay/${link.token}`);
    } catch (err: any) {
      Alert.alert('Payment', err.message || 'Could not open the payment page. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  // Submit change request
  const handleSubmitChange = async () => {
    Keyboard.dismiss();
    if (!changeDetails.trim() || !booking?.id) return;
    setSubmittingChange(true);
    try {
      await api.createChangeRequest({
        bookingId: booking.id,
        requestType: changeType,
        details: changeDetails.trim()
      });
      setChangeSuccess('Your change request has been submitted to Operations.');
      setChangeDetails('');
      await loadData();
      setTimeout(() => {
        setShowChangeModal(false);
        setChangeSuccess(null);
      }, 1500);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit change request.');
    } finally {
      setSubmittingChange(false);
    }
  };

  // Submit cancellation request
  const handleSubmitCancel = async () => {
    Keyboard.dismiss();
    if (!cancelReason.trim() || !booking?.id) return;
    setSubmittingCancel(true);
    try {
      await api.createCancellationRequest({
        bookingId: booking.id,
        reason: cancelReason.trim()
      });
      setCancelSuccess('Cancellation request submitted to Operations.');
      setCancelReason('');
      await loadData();
      setTimeout(() => {
        setShowCancelModal(false);
        setCancelSuccess(null);
      }, 1500);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to submit cancellation.');
    } finally {
      setSubmittingCancel(false);
    }
  };

  // Repeat booking creates a fresh draft prefilling route & vehicle without carrying assignments or payments
  const handleRepeatBooking = async () => {
    if (!booking) return;
    const job = booking.job || {};
    await bookingDraftStorage.saveDraft({
      serviceType: job.serviceType || 'point_to_point',
      vehicleSlug: job.vehicleSlug || 'mercedes-benz-s-class-580-e',
      pickupAddress: job.pickupAddress || '',
      dropoffAddress: job.dropoffAddress || '',
      pickupDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      pickupTime: '10:00',
      hourlyHours: job.hourlyHours || 3,
      airportPoint: null,
      services: [],
      serviceQuantities: {},
      returnJourney: false,
      returnAddress: '',
      returnDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      returnTime: '14:00',
      passengers: job.passengers || 1,
      largeSuitcases: job.largeSuitcases || 1,
      cabinBags: job.cabinBags || 1,
      specialBaggageNotes: '',
      bookerName: booking.bookerName || '',
      bookerEmail: booking.bookerEmail || '',
      bookerPhone: booking.bookerPhone || '',
      isPassengerBooker: true,
      passengerName: '',
      passengerPhone: '',
      journeyNotes: '',
      termsAccepted: false,
      arrivalAirport: job.airportDetails?.airport || 'Heathrow (LHR)',
      flightNumber: '',
      airline: job.airportDetails?.airline || '',
      terminal: job.airportDetails?.terminal || '',
      flightDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
      scheduledFlightArrivalDateTime: '',
      requestedChauffeurPickupDateTime: '',
      meetAndGreetRequested: false,
      airportParkingRequested: false,
      childSeats: 0,
      signboardName: '',
      departureAirport: job.airportDetails?.airport || 'Heathrow (LHR)',
      scheduledFlightDepartureDateTime: '',
      desiredAirportArrivalDateTime: ''
    });

    router.push({
      pathname: '/(customer)/book',
      params: { repeat: 'true' }
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Journey Details" subtitle={reference} onBack={() => router.back()} />
        <View style={styles.loaderContainer}>
          <ActivityIndicator color={colors.gold} size="large" />
          <Text style={styles.loaderText}>Retrieving journey record...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error || !booking) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Journey Details" subtitle="Error" onBack={() => router.back()} />
        <View style={styles.content}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to Retrieve Journey</Text>
            <Text style={styles.errorBody}>{error || 'Booking was not found or access is restricted.'}</Text>
            <PrimaryButton title="RETURN TO MY JOURNEYS" onPress={() => router.back()} style={{ marginTop: spacing.md }} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const job = booking.job || {};
  const quotes: any[] = booking.quotes || [];
  const changeRequests: any[] = booking.changeRequests || [];
  const cancellationRequests: any[] = booking.cancellationRequests || [];

  // Determine separate states
  const commercialStatus = booking.status; // 'requested' | 'confirmed' | 'cancelled'
  const serviceState =
    commercialStatus === 'confirmed' ? 'Scheduled & Assigned' : commercialStatus === 'requested' ? 'Pending Quote Review' : 'Cancelled';
  const paymentState =
    commercialStatus === 'confirmed'
      ? 'Account Billing / Invoice on File'
      : 'Quotation Required (No Card Capture)';

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title={booking.publicReference}
        subtitle={(job.serviceType || 'TRANSFER').replace('_', ' ').toUpperCase()}
        onBack={() => router.back()}
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Status Triad Card */}
        <View style={styles.triadCard}>
          <Text style={styles.triadSectionTitle}>OPERATIONAL & COMMERCIAL STATUS</Text>

          <View style={styles.triadRow}>
            <View style={styles.triadCol}>
              <Text style={styles.triadKey}>Commercial State</Text>
              <View style={{ marginTop: 4 }}>
                <StatusChip status={commercialStatus} />
              </View>
            </View>

            <View style={styles.triadCol}>
              <Text style={styles.triadKey}>Service Status</Text>
              <Text style={styles.triadVal}>{serviceState}</Text>
            </View>
          </View>

          <View style={[styles.triadRow, { marginTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder, paddingTop: spacing.xs }]}>
            <View style={styles.triadCol}>
              <Text style={styles.triadKey}>Finance / Settlement</Text>
              <Text style={styles.triadValGold}>{paymentState}</Text>
            </View>
          </View>
        </View>

        {/* Chauffeur Details */}
        <View style={styles.card}>
          <Text style={styles.cardHeaderSmall}>ASSIGNED EXECUTIVE CHAUFFEUR</Text>
          {booking.chauffeurName ? (
            <View style={styles.chauffeurInfo}>
              <Text style={styles.chauffeurName}>👤 {booking.chauffeurName}</Text>
              <Text style={styles.chauffeurDetail}>📞 {booking.chauffeurPhone || 'Direct line provided upon dispatch'}</Text>
              <Text style={styles.chauffeurDetail}>
                🚗 {job.vehicleName} · Reg: {booking.vehicleReg || 'Verified Mercedes Fleet'}
              </Text>
            </View>
          ) : (
            <View style={styles.unassignedBox}>
              <Text style={styles.unassignedTitle}>Assignment in Progress</Text>
              <Text style={styles.unassignedBody}>
                Your chauffeur and verified vehicle registration are assigned and released 12-24 hours prior to scheduled departure.
              </Text>
            </View>
          )}

          {job.serviceType === 'airport_pickup' && (
            <View style={styles.meetingBox}>
              <Text style={styles.meetingTitle}>📍 Meeting Instructions</Text>
              <Text style={styles.meetingBody}>
                Your chauffeur will wait inside {job.airportDetails?.terminal || 'the terminal'} arrivals hall displaying a signboard for{' '}
                <Text style={{ color: colors.white, fontWeight: '700' }}>
                  "{job.airportDetails?.signboardName || booking.bookerName}"
                </Text>.
              </Text>
            </View>
          )}
        </View>

        {(booking?.vehicles || []).length > 1 && (
          <View style={{ marginBottom: spacing.lg }}>
            <Text style={{ color: colors.gold, fontWeight: '700', marginBottom: spacing.xs }}>Vehicles on this booking</Text>
            {booking.vehicles.map((v: any) => (
              <Text key={v.jobId} style={{ color: colors.white, fontSize: 13, marginBottom: 2 }}>
                {v.vehicleName}: {v.passengers} passenger{v.passengers === 1 ? '' : 's'}, {v.largeSuitcases} large, {v.cabinBags} cabin{v.childSeats ? `, ${v.childSeats} child seat${v.childSeats === 1 ? '' : 's'}` : ''}
              </Text>
            ))}
          </View>
        )}

        {/* Add another vehicle: the extra fare joins the booking and is paid with the rest */}
        {booking && !['cancelled', 'completed'].includes(String(booking.status)) && (
          addingVehicle
            ? <AddVehicleForm mode="customer" loadVehicles={() => api.request<any[]>('/api/v1/vehicles')} submit={(body) => api.addCustomerVehicle(reference, body)} onDone={() => { loadData(); }} />
            : <SecondaryButton title="ADD ANOTHER VEHICLE" onPress={() => setAddingVehicle(true)} style={{ marginBottom: spacing.lg }} />
        )}

        {/* Fare, charges after the trip, and payment */}
        {charges && charges.farePence != null && (
          <View style={styles.card}>
            <Text style={styles.cardHeaderSmall}>FARE & PAYMENTS</Text>
            {charges.bookingFare && (
              <View style={styles.payRow}>
                <Text style={styles.payKey}>Booking fare{charges.bookingFare.vatPence != null ? ` (VAT ${gbp(charges.bookingFare.vatPence)} included)` : ''}</Text>
                <Text style={styles.payVal}>{gbp(charges.bookingFare.totalPence)}</Text>
              </View>
            )}
            {(charges.charges || []).map((c: any) => (
              <View key={c.id} style={styles.payRow}>
                <Text style={[styles.payKey, { flex: 1, paddingRight: 8 }]}>
                  {c.description}{c.vatPence > 0 ? ` (VAT ${gbp(c.vatPence)} included)` : ''}
                </Text>
                <Text style={styles.payVal}>{gbp(c.totalPence)}</Text>
              </View>
            ))}
            <View style={[styles.payRow, styles.payRowTop]}>
              <Text style={styles.payKey}>Paid</Text>
              <Text style={styles.payVal}>{gbp(charges.paidPence || 0)}</Text>
            </View>
            <View style={styles.payRow}>
              <Text style={styles.payTotalKey}>{charges.outstandingPence > 0 ? 'To pay' : 'Balance'}</Text>
              <Text style={styles.payTotalKey}>{gbp(charges.outstandingPence || 0)}</Text>
            </View>
            {charges.outstandingPence > 0 && booking?.status !== 'cancelled' && (
              <PrimaryButton
                title={paying ? 'OPENING PAYMENT...' : `PAY ${gbp(charges.outstandingPence)}`}
                onPress={handlePay}
                disabled={paying}
                style={{ marginTop: spacing.md }}
              />
            )}
            <Text style={styles.payNote}>
              Waiting time, parking, tolls and any extra time or miles are added after your journey, itemised here with VAT where it applies.
            </Text>
          </View>
        )}

        {/* Itinerary Timeline */}
        <ItineraryTimeline
          pickupAddress={job.pickupAddress || 'London'}
          dropoffAddress={job.dropoffAddress || 'London'}
          pickupTime={job.pickupAt || booking.submittedAt}
          serviceType={job.serviceType || 'point_to_point'}
          vehicleName={job.vehicleName}
          passengers={job.passengers}
          largeSuitcases={job.largeSuitcases}
          cabinBags={job.cabinBags}
          airportDetails={job.airportDetails}
        />

        {/* Quotations Section */}
        <View style={styles.card}>
          <View style={styles.quotesHeaderRow}>
            <Text style={styles.cardHeaderSmall}>OFFICIAL QUOTATIONS ({quotes.length})</Text>
          </View>

          {quotes.length === 0 ? (
            <Text style={styles.noQuotesText}>
              Quotation pending review by our operations team. You will be notified once issued.
            </Text>
          ) : (
            quotes.map((q: any) => {
              const isIssued = q.status === 'issued';
              const formatMoney = (pence: number) => `£${(pence / 100).toFixed(2)}`;
              return (
                <View key={q.id} style={styles.quoteRowItem}>
                  <View style={styles.quoteItemHeader}>
                    <Text style={styles.quoteItemTitle}>Revision V{q.version_number || q.versionNumber}</Text>
                    <StatusChip status={q.status} />
                  </View>
                  <Text style={styles.quotePrice}>{formatMoney(q.total_pence || q.totalPence)}</Text>
                  <Text style={styles.quoteDate}>
                    Issued: {new Date(q.created_at || q.createdAt).toLocaleDateString('en-GB')}
                  </Text>

                  <PrimaryButton
                    title={isIssued ? 'REVIEW & ACCEPT QUOTE →' : 'VIEW QUOTE DETAILS'}
                    onPress={() => router.push(`/(customer)/quotes/${q.id}` as any)}
                    style={{ marginTop: spacing.sm }}
                  />
                </View>
              );
            })
          )}
        </View>

        {/* Change / Cancellation Requests History */}
        {(changeRequests.length > 0 || cancellationRequests.length > 0) && (
          <View style={styles.card}>
            <Text style={styles.cardHeaderSmall}>REQUESTS & ITINERARY VARIATIONS</Text>
            {changeRequests.map((cr) => (
              <View key={cr.id} style={styles.reqItem}>
                <View style={styles.reqHeader}>
                  <Text style={styles.reqType}>Change: {cr.request_type || cr.requestType}</Text>
                  <StatusChip status={cr.status} />
                </View>
                <Text style={styles.reqDetails}>{cr.details}</Text>
                <Text style={styles.reqNotice}>
                  * Current confirmed itinerary remains active until Operations review.
                </Text>
              </View>
            ))}

            {cancellationRequests.map((can) => (
              <View key={can.id} style={styles.reqItem}>
                <View style={styles.reqHeader}>
                  <Text style={styles.reqType}>Cancellation Request</Text>
                  <StatusChip status={can.status} />
                </View>
                <Text style={styles.reqDetails}>{can.reason}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Action Buttons: Request Change, Cancel, Repeat */}
        <View style={styles.actionButtonGroup}>
          {commercialStatus !== 'cancelled' && (
            <>
              <SecondaryButton
                title="REQUEST ITINERARY CHANGE"
                onPress={() => setShowChangeModal(true)}
                style={styles.actionBtn}
              />
              <SecondaryButton
                title="REQUEST CANCELLATION"
                onPress={() => setShowCancelModal(true)}
                style={[styles.actionBtn, { borderColor: '#EF4444' }]}
              />
            </>
          )}

          <PrimaryButton
            title="REPEAT BOOKING (NEW DRAFT)"
            onPress={handleRepeatBooking}
            style={styles.actionBtn}
          />
        </View>

        {/* Concierge In-App Messaging */}
        <View style={styles.card}>
          <View style={styles.msgHeaderRow}>
            <Text style={styles.cardHeaderSmall}>CONCIERGE & DISPATCH MESSAGES</Text>
            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Live Sync</Text>
            </View>
          </View>
          <Text style={styles.msgSubtitle}>
            Direct communication with our operations team regarding this transfer.
          </Text>

          <View style={styles.messageThread}>
            {messages.length === 0 ? (
              <Text style={styles.noMsgs}>No messages sent yet. Ask dispatch any question below.</Text>
            ) : (
              messages.map((m) => (
                <View
                  key={m.id}
                  style={[
                    styles.msgBubble,
                    m.senderName === booking.bookerName ? styles.msgBubbleCustomer : styles.msgBubbleStaff
                  ]}
                >
                  <Text style={styles.msgSender}>{m.senderName || 'Concierge'}</Text>
                  <Text style={styles.msgContent}>{m.message}</Text>
                  <Text style={styles.msgTime}>
                    {new Date(m.createdAt || m.created_at).toLocaleTimeString('en-GB', {
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </Text>
                </View>
              ))
            )}
          </View>

          <View style={styles.msgInputRow}>
            <TextInput
              style={styles.msgInput}
              placeholder="Type message to concierge..."
              placeholderTextColor={colors.textSecondary}
              value={msgInput}
              onChangeText={setMsgInput}
            />
            <TouchableOpacity
              style={[styles.sendBtn, sendingMsg && { opacity: 0.5 }]}
              onPress={handleSendMessage}
              disabled={sendingMsg}
            >
              <Text style={styles.sendBtnText}>{sendingMsg ? '...' : 'SEND'}</Text>
            </TouchableOpacity>
          </View>
        </View>
        {!!booking?.job?.id && booking?.job?.chauffeurConfirmed && <LiveTracking jobId={booking.job.id} />}
        {!!booking?.job?.id && booking?.job?.chauffeurConfirmed && <ChatLink jobId={booking.job.id} label="CHAT WITH YOUR CHAUFFEUR" />}
        {!!reference && <RideReviewCard reference={reference} />}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Change Request Modal */}
      <Modal
        visible={showChangeModal}
        animationType="slide"
        transparent
        onRequestClose={() => {
          Keyboard.dismiss();
          setShowChangeModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalOverlay}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>

          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Request Itinerary Change</Text>
                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowChangeModal(false);
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Text style={styles.modalCloseIcon}>✕</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalSubtitle}>
                Please describe your schedule, location, or vehicle change. The current confirmed booking remains locked until reviewed.
              </Text>

              <Text style={styles.inputLabel}>VARIATION CATEGORY</Text>
              <View style={styles.typeOptionsRow}>
                {['schedule_time', 'pickup_location', 'dropoff_location', 'vehicle_class', 'passengers'].map(
                  (t) => (
                    <TouchableOpacity
                      key={t}
                      style={[styles.typePill, changeType === t && styles.typePillActive]}
                      onPress={() => {
                        Keyboard.dismiss();
                        setChangeType(t);
                      }}
                    >
                      <Text style={[styles.typePillText, changeType === t && styles.typePillTextActive]}>
                        {t.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>

              <View style={styles.labelWithActionRow}>
                <Text style={styles.inputLabel}>DETAILS OF REQUIRED CHANGE</Text>
                <TouchableOpacity
                  onPress={Keyboard.dismiss}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.dismissKeyboardText}>Done</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { height: 90 }]}
                placeholder="e.g. Please delay pickup by 45 minutes due to meeting run-over."
                placeholderTextColor={colors.textSecondary}
                multiline
                value={changeDetails}
                onChangeText={setChangeDetails}
                returnKeyType="done"
                blurOnSubmit={true}
                onSubmitEditing={Keyboard.dismiss}
              />

              {changeSuccess && <Text style={styles.successText}>✓ {changeSuccess}</Text>}

              <View style={styles.modalBtnRow}>
                <SecondaryButton
                  title="CANCEL"
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowChangeModal(false);
                  }}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title={submittingChange ? 'SUBMITTING...' : 'SUBMIT REQUEST'}
                  onPress={handleSubmitChange}
                  disabled={submittingChange}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>

      {/* Cancellation Request Modal */}
      <Modal
        visible={showCancelModal}
        animationType="slide"
        transparent
        onRequestClose={() => {
          Keyboard.dismiss();
          setShowCancelModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior="padding"
          style={styles.modalOverlay}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={StyleSheet.absoluteFill} />
          </TouchableWithoutFeedback>

          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeaderRow}>
                <Text style={styles.modalTitle}>Request Booking Cancellation</Text>
                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowCancelModal(false);
                  }}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Text style={styles.modalCloseIcon}>✕</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.modalSubtitle}>
                Cancellations are subject to policy notice windows. Please state your reason.
              </Text>

              <View style={styles.labelWithActionRow}>
                <Text style={styles.inputLabel}>CANCELLATION REASON</Text>
                <TouchableOpacity
                  onPress={Keyboard.dismiss}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={styles.dismissKeyboardText}>Done</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.input, { height: 90 }]}
                placeholder="e.g. Flight cancelled / travel plans rearranged."
                placeholderTextColor={colors.textSecondary}
                multiline
                value={cancelReason}
                onChangeText={setCancelReason}
                returnKeyType="done"
                blurOnSubmit={true}
                onSubmitEditing={Keyboard.dismiss}
              />

              {cancelSuccess && <Text style={styles.successText}>✓ {cancelSuccess}</Text>}

              <View style={styles.modalBtnRow}>
                <SecondaryButton
                  title="KEEP BOOKING"
                  onPress={() => {
                    Keyboard.dismiss();
                    setShowCancelModal(false);
                  }}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title={submittingCancel ? 'SUBMITTING...' : 'CONFIRM REQUEST'}
                  onPress={handleSubmitCancel}
                  disabled={submittingCancel}
                  style={[{ flex: 1, backgroundColor: '#EF4444' }]}
                />
              </View>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.charcoal
  },
  content: {
    padding: spacing.gutter,
    paddingBottom: spacing.xxxl
  },
  loaderContainer: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md
  },
  errorCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.error,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.xl,
    alignItems: 'center'
  },
  errorTitle: {
    color: '#F87171',
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  errorBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    textAlign: 'center'
  },
  triadCard: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  triadSectionTitle: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  triadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between'
  },
  triadCol: {
    flex: 1
  },
  triadKey: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600'
  },
  triadVal: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    marginTop: 4
  },
  triadValGold: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    marginTop: 4
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  payRowTop: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', marginTop: 6, paddingTop: 8 },
  payKey: { color: colors.textSecondary, fontSize: typography.fontSize.xs },
  payVal: { color: colors.white, fontSize: typography.fontSize.xs, fontWeight: '600' },
  payTotalKey: { color: colors.gold, fontSize: typography.fontSize.body, fontWeight: '700' },
  payNote: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: spacing.sm },
  cardHeaderSmall: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: spacing.sm
  },
  chauffeurInfo: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  chauffeurName: {
    color: colors.white,
    fontFamily: typography.fontFamily.sans,
    fontSize: typography.fontSize.body,
    fontWeight: '700',
    marginBottom: 4
  },
  chauffeurDetail: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginTop: 2
  },
  unassignedBox: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  unassignedTitle: {
    color: colors.white,
    fontWeight: '700',
    fontSize: typography.fontSize.sm,
    marginBottom: 4
  },
  unassignedBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  meetingBox: {
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderRadius: 6,
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.goldBorder
  },
  meetingTitle: {
    color: colors.gold,
    fontWeight: '700',
    fontSize: 11,
    marginBottom: 2
  },
  meetingBody: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 16
  },
  quotesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  noQuotesText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    fontStyle: 'italic',
    paddingVertical: spacing.sm
  },
  quoteRowItem: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    marginTop: spacing.sm
  },
  quoteItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4
  },
  quoteItemTitle: {
    color: colors.white,
    fontWeight: '700',
    fontSize: typography.fontSize.sm
  },
  quotePrice: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: 20,
    fontWeight: '700',
    marginVertical: 4
  },
  quoteDate: {
    color: colors.textSecondary,
    fontSize: 10
  },
  reqItem: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: 6,
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  reqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4
  },
  reqType: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  reqDetails: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 16
  },
  reqNotice: {
    color: colors.goldMuted,
    fontSize: 10,
    marginTop: 4,
    fontStyle: 'italic'
  },
  actionButtonGroup: {
    gap: spacing.sm,
    marginBottom: spacing.md
  },
  actionBtn: {
    width: '100%'
  },
  msgSubtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    marginBottom: spacing.sm
  },
  messageThread: {
    maxHeight: 220,
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginBottom: spacing.sm
  },
  noMsgs: {
    color: colors.textSecondary,
    fontSize: 11,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: spacing.lg
  },
  msgBubble: {
    borderRadius: 8,
    padding: spacing.sm,
    marginBottom: spacing.xs,
    maxWidth: '85%'
  },
  msgBubbleCustomer: {
    alignSelf: 'flex-end',
    backgroundColor: 'rgba(215, 182, 93, 0.2)',
    borderWidth: 1,
    borderColor: colors.goldBorder
  },
  msgBubbleStaff: {
    alignSelf: 'flex-start',
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  msgSender: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 2
  },
  msgContent: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    lineHeight: 16
  },
  msgTime: {
    color: colors.textSecondary,
    fontSize: 9,
    alignSelf: 'flex-end',
    marginTop: 2
  },
  msgInputRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  msgInput: {
    flex: 1,
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.inputBorderRadius,
    color: colors.white,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: typography.fontSize.xs
  },
  sendBtn: {
    backgroundColor: colors.gold,
    borderRadius: layout.buttonBorderRadius,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center'
  },
  sendBtnText: {
    color: colors.charcoal,
    fontWeight: '700',
    fontSize: 11
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    backgroundColor: colors.charcoalCard,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: colors.goldBorder,
    padding: spacing.lg,
    maxHeight: '90%'
  },
  modalTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.subheading,
    fontWeight: '700',
    marginBottom: 4
  },
  modalSubtitle: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    lineHeight: 18,
    marginBottom: spacing.md
  },
  inputLabel: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 6
  },
  typeOptionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: spacing.md
  },
  typePill: {
    backgroundColor: colors.charcoalSurface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  typePillActive: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.15)'
  },
  typePillText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: '600'
  },
  typePillTextActive: {
    color: colors.gold,
    fontWeight: '700'
  },
  input: {
    backgroundColor: colors.charcoalSurface,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.inputBorderRadius,
    color: colors.white,
    padding: spacing.sm,
    fontSize: typography.fontSize.xs,
    textAlignVertical: 'top',
    marginBottom: spacing.md
  },
  successText: {
    color: '#22C55E',
    fontSize: typography.fontSize.xs,
    fontWeight: '700',
    marginBottom: spacing.md
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm
  },
  modalHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4
  },
  modalCloseIcon: {
    color: colors.textSecondary,
    fontSize: 18,
    fontWeight: '700',
    paddingHorizontal: 4
  },
  labelWithActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6
  },
  dismissKeyboardText: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '600'
  },
  msgHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981'
  },
  liveText: {
    color: '#10B981',
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5
  }
});
