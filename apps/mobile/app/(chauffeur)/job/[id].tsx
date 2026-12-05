import React, { useState, useEffect, useCallback, useRef } from 'react';
import { ChatLink } from '../../../src/components/ChatLink';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollViewInstance
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useShareLocation } from '../../../src/hooks/useShareLocation';
import { colors, layout, spacing, typography } from '../../../src/theme/tokens';
import { BrandHeader } from '../../../src/components/BrandHeader';
import { PrimaryButton } from '../../../src/components/PrimaryButton';
import { SecondaryButton } from '../../../src/components/SecondaryButton';
import { StatusChip } from '../../../src/components/StatusChip';
import { useAuth } from '../../../src/auth/AuthContext';
import { ChauffeurJob, QueuedOperationalEvent, queueOperationalEvent, newEventId, getPendingEvents } from '../../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../../src/api/client';

interface ServiceEvent {
  id: string;
  event_type: string;
  occurred_at: string;
  received_at: string;
  notes?: string;
}

export default function ChauffeurJobDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const router = useRouter();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The answer to "any expenses?" for the completion in progress, kept so a retry after "waiting is open" sends it too.
  const expensesRef = useRef<'entered' | 'none' | undefined>(undefined);

  const [job, setJob] = useState<(ChauffeurJob & { events?: ServiceEvent[] }) | null>(null);
  // Lets the customer follow the car while the journey is under way.
  useShareLocation(id, job?.service_status);
  const [isLoading, setIsLoading] = useState(true);
  // Why the transfer could not be loaded (shown instead of a bare failure message), so the chauffeur knows whether to retry or sign in again.
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Waiting sessions (an overlay on the ride; the ride status is never changed by waiting)
  const [waiting, setWaiting] = useState<{ active: any | null; sessions: any[]; totalWaitedSeconds: number } | null>(null);
  const [pendingSync, setPendingSync] = useState(0);
  // Mileage and costs recorded for billing: start and end mileage, parking and tolls.
  const [trip, setTrip] = useState<any | null>(null);
  const [tripLoaded, setTripLoaded] = useState(false);
  const [startMileage, setStartMileage] = useState('');
  const [endMileage, setEndMileage] = useState('');
  const [parkingPounds, setParkingPounds] = useState('');
  const [tollPounds, setTollPounds] = useState('');
  const [tripBusy, setTripBusy] = useState(false);
  const [waitReason, setWaitReason] = useState('');
  const [waitStop, setWaitStop] = useState('');
  const [waitBusy, setWaitBusy] = useState(false);
  const [discardVisible, setDiscardVisible] = useState(false);
  const [discardNote, setDiscardNote] = useState('');

  // Decline Modal (only before the transfer is acknowledged)
  const [declineVisible, setDeclineVisible] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  // No-Show Modal
  const [noShowModalVisible, setNoShowModalVisible] = useState(false);
  const [noShowNotes, setNoShowNotes] = useState('');

  const fetchJob = useCallback(async (attempt = 0): Promise<void> => {
    if (!token || !id) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        setJob(data);
        setLoadProblem(null);
      } else if (res.status !== 403 && attempt === 0 && res.status !== 401) {
        // Opened straight from a notification the moment the job was assigned: try once more before giving up.
        await new Promise((r) => setTimeout(r, 1500));
        return fetchJob(1);
      } else if (res.status === 401) {
        setLoadProblem('Your sign-in has expired. Please sign out and sign in again.');
      } else if (res.status === 404) {
        setLoadProblem('This transfer no longer exists. It may have been cancelled or removed by operations.');
      } else if (res.status >= 500) {
        setLoadProblem(`The server had a problem loading this transfer (error ${res.status}). Please try again in a moment.`);
      } else if (res.status === 403) {
        Alert.alert(
          'Access Denied',
          'You are no longer assigned to this transfer. It may have been reassigned or cancelled by operations.',
          [{ text: 'Return to Today', onPress: () => router.replace('/(chauffeur)') }]
        );
      }
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        return fetchJob(1);
      }
      setLoadProblem('No connection to the server. Check your internet and try again.');
    } finally {
      setIsLoading(false);
    }
  }, [id, token, router]);

  useEffect(() => {
    fetchJob();
  }, [fetchJob]);

  const loadWaiting = useCallback(async () => {
    if (!token || !id) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${id}/waiting`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setWaiting(await res.json());
    } catch {
      /* offline: keep what is shown */
    }
    try {
      setPendingSync((await getPendingEvents()).filter((e) => e.jobId === id).length);
    } catch {
      /* ignore */
    }
  }, [token, id]);

  useEffect(() => {
    loadWaiting();
  }, [loadWaiting, job?.service_status]);

  const loadTrip = useCallback(async () => {
    if (!token || !id) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${id}/trip`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const t = await res.json();
        setTrip(t);
        setTripLoaded(true);
        setParkingPounds((p) => p || (t.parkingPence ? (t.parkingPence / 100).toFixed(2) : ''));
        setTollPounds((p) => p || (t.tollPence ? (t.tollPence / 100).toFixed(2) : ''));
      }
    } catch {
      /* offline: the mileage card says so */
    }
  }, [token, id]);

  useEffect(() => {
    loadTrip();
  }, [loadTrip, job?.service_status]);

  const tripCall = async (action: 'start' | 'costs' | 'end', body: Record<string, unknown>, okText?: string) => {
    if (!token || !job || tripBusy) return false;
    setTripBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/trip/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...body, occurred_at: new Date().toISOString() })
      });
      if (res.ok) {
        const t = await res.json();
        setTrip(t);
        setTripLoaded(true);
        if (okText) Alert.alert('Saved', okText);
        return true;
      }
      const err = await res.json().catch(() => ({}));
      Alert.alert('Mileage', err?.error?.message || err?.message || 'Could not save. Please check the figures and try again.');
    } catch {
      Alert.alert('No connection', 'Mileage needs a connection. Please try again when you are back online.');
    } finally {
      setTripBusy(false);
    }
    return false;
  };

  const poundsToPence = (v: string) => Math.round((parseFloat(v) || 0) * 100);

  const WAIT_STAGES = ['arrived', 'passenger_onboard', 'in_progress'];

  const toggleWaiting = async () => {
    if (!job || !token || waitBusy) return;
    setWaitBusy(true);
    const starting = !waiting?.active;
    const eventId = newEventId(); // one id per tap: sending it twice cannot create two sessions
    const occurredAt = new Date().toISOString();
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/waiting/${starting ? 'start' : 'end'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ client_event_id: eventId, occurred_at: occurredAt, reason: starting ? waitReason || undefined : undefined, stop_reference: starting ? waitStop || undefined : undefined })
      });
      if (res.ok) {
        if (starting) { setWaitReason(''); setWaitStop(''); }
        await loadWaiting();
      } else {
        const err = await res.json().catch(() => ({}));
        Alert.alert('Waiting', err?.error?.message || err?.message || 'Could not change waiting.');
        await loadWaiting();
      }
    } catch {
      // No connection: keep the tap, with its id and the real time, and send it when back online.
      await queueOperationalEvent(job.id, job.booking_reference, starting ? 'waiting_start' : 'waiting_end', {
        eventId, occurredAt, reason: starting ? waitReason || undefined : undefined, stopReference: starting ? waitStop || undefined : undefined
      });
      setWaiting((w) => ({
        sessions: w?.sessions || [],
        totalWaitedSeconds: w?.totalWaitedSeconds || 0,
        active: starting ? { id: eventId, startedAt: occurredAt, status: 'active', pending: true } : null
      }));
      Alert.alert('Saved on this phone', 'No connection. This will be sent automatically and the server will check the times.');
      setPendingSync((n) => n + 1);
    } finally {
      setWaitBusy(false);
    }
  };

  const completeWith = async (resolution: 'end_now' | 'discard', notes?: string) => {
    if (!job || !token) return;
    setIsActionLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/actions/completed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ client_event_id: newEventId(), occurred_at: new Date().toISOString(), waiting_resolution: resolution, notes, expenses_confirmation: expensesRef.current })
      });
      if (res.ok) {
        setDiscardVisible(false);
        setDiscardNote('');
        await fetchJob();
        await loadWaiting();
      } else {
        const err = await res.json().catch(() => ({}));
        Alert.alert('Notice', err?.error?.message || err?.message || 'Could not complete the transfer.');
      }
    } catch {
      Alert.alert('Network Error', 'You need a connection to finish with a waiting session open.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleProgress = async (nextAction: QueuedOperationalEvent['action'], expenses?: 'entered' | 'none') => {
    if (!job || !token) return;
    if (nextAction === 'completed') expensesRef.current = expenses;
    setIsActionLoading(true);
    const eventId = newEventId();

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/actions/${nextAction}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            occurred_at: new Date().toISOString(),
            client_event_id: eventId,
            expenses_confirmation: nextAction === 'completed' ? expenses : undefined
          })
        }
      );

      if (res.ok) {
        await fetchJob();
      } else if (res.status === 409 && (await res.clone().json().catch(() => ({})))?.error?.code === 'waiting_open') {
        Alert.alert(
          'Waiting is still running',
          'Choose what to do with the open waiting session before you finish.',
          [
            { text: 'End waiting now', onPress: () => completeWith('end_now') },
            { text: 'Discard it', style: 'destructive', onPress: () => setDiscardVisible(true) },
            { text: 'Keep waiting', style: 'cancel' }
          ]
        );
      } else if (res.status === 403) {
        Alert.alert('Reassigned', 'Transfer access has been revoked or reassigned.');
        router.replace('/(chauffeur)');
      } else {
        const err = await res.json().catch(() => ({ message: 'Action failed' }));
        Alert.alert('Notice', err?.error?.message || err.message || 'Action failed');
      }
    } catch {
      // Offline fallback
      await queueOperationalEvent(job.id, job.booking_reference, nextAction, { eventId, expensesConfirmation: nextAction === 'completed' ? expenses : undefined });
      Alert.alert(
        'Recorded Offline',
        `Network unavailable. '${nextAction.replace('_', ' ').toUpperCase()}' will automatically sync once connectivity returns.`
      );
      setJob({ ...job, service_status: nextAction });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDecline = async () => {
    if (!job || !token) return;
    if (declineReason.trim().length < 3) {
      Alert.alert('Reason needed', 'Please tell dispatch why you cannot take this transfer.');
      return;
    }
    setIsActionLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/decline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: declineReason.trim() })
      });
      if (res.ok) {
        setDeclineVisible(false);
        setDeclineReason('');
        Alert.alert('Declined', 'Dispatch has been told and will choose another chauffeur.');
        router.replace('/(chauffeur)');
      } else {
        const err = await res.json().catch(() => ({}));
        Alert.alert('Notice', err?.error?.message || err?.message || 'Could not decline this transfer.');
      }
    } catch {
      Alert.alert('Network Error', 'Could not reach the server. Try again when you have a connection.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleConfirmNoShow = async () => {
    if (!job || !token) return;
    setIsActionLoading(true);

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/chauffeur/jobs/${job.id}/actions/no_show`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            notes: noShowNotes || 'Passenger did not arrive within authorized waiting window.',
            occurred_at: new Date().toISOString()
          })
        }
      );

      if (res.ok) {
        Alert.alert(
          'No-Show Recorded',
          'Operations dispatch has been alerted. An operational task was opened for supervisor review.'
        );
        await fetchJob();
      } else {
        const err = await res.json().catch(() => ({ message: 'Could not record no-show' }));
        Alert.alert('Notice', err.message);
      }
    } catch {
      await queueOperationalEvent(job.id, job.booking_reference, 'no_show', {
        notes: noShowNotes
      });
      Alert.alert('Offline Recorded', 'No-show report queued offline.');
      setJob({ ...job, service_status: 'no_show' });
    } finally {
      setIsActionLoading(false);
      setNoShowModalVisible(false);
      setNoShowNotes('');
    }
  };

  const openNavigation = (provider: 'google' | 'apple' | 'waze') => {
    if (!job) return;
    // Until the passenger is on board the chauffeur is heading to the pickup; after that, to the drop-off.
    const toPickup = ['planned', 'acknowledged', 'en_route', 'arrived'].includes(job.service_status);
    const dest = encodeURIComponent(toPickup ? job.pickup_address : job.dropoff_address);

    let url = '';
    if (provider === 'google') {
      url = `https://www.google.com/maps/dir/?api=1&destination=${dest}`;
    } else if (provider === 'apple') {
      url = `maps:0,0?q=${dest}`;
    } else if (provider === 'waze') {
      url = `https://waze.com/ul?q=${dest}`;
    }

    Linking.canOpenURL(url).then((supported) => {
      if (supported) {
        Linking.openURL(url);
      } else {
        // Fallback to web google maps
        Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${dest}`);
      }
    });
  };

  const getNextAction = (status: string): { label: string; action: QueuedOperationalEvent['action'] } | null => {
    switch (status) {
      case 'planned':
        return { label: 'ACKNOWLEDGE TRANSFER', action: 'acknowledged' };
      case 'acknowledged':
        return { label: 'EN ROUTE TO PICKUP', action: 'en_route' };
      case 'en_route':
        return { label: 'ARRIVED ON LOCATION', action: 'arrived' };
      case 'arrived':
        return { label: 'PASSENGER ONBOARD', action: 'passenger_onboard' };
      case 'passenger_onboard':
        return { label: 'START JOURNEY', action: 'in_progress' };
      case 'in_progress':
        return { label: 'COMPLETE TRANSFER', action: 'completed' };
      default:
        return null;
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Job Details" showRoleBadge />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.gold} />
        </View>
      </SafeAreaView>
    );
  }

  if (!job) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <BrandHeader title="Job Details" showRoleBadge />
        <View style={styles.centered}>
          <Text style={styles.errorText}>Transfer details could not be loaded.</Text>
          {!!loadProblem && <Text style={[styles.errorText, { fontSize: 12, marginTop: spacing.xs }]}>{loadProblem}</Text>}
          <PrimaryButton
            title="TRY AGAIN"
            onPress={() => { setIsLoading(true); setLoadProblem(null); fetchJob(); }}
            style={{ marginTop: spacing.md }}
          />
          <SecondaryButton
            title="BACK TO TODAY"
            onPress={() => router.replace('/(chauffeur)')}
            style={{ marginTop: spacing.md }}
          />
        </View>
      </SafeAreaView>
    );
  }

  const nextStep = getNextAction(job.service_status);

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title={`Transfer #${job.booking_reference}`}
        subtitle={job.service_type?.replace('-', ' ').toUpperCase()}
        showRoleBadge
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        {/* Status Bar */}
        <View style={styles.statusRow}>
          <Text style={styles.statusLabel}>OPERATIONAL STATUS:</Text>
          <StatusChip status={job.service_status as any} />
        </View>

        {/* Primary Milestone Action (Stationary Ergonomics) */}
        {nextStep ? (
          <PrimaryButton
            title={nextStep.label}
            onPress={() => {
              // Start mileage before the journey begins; end mileage before it is completed (when the server could be reached).
              if (tripLoaded && nextStep.action === 'in_progress' && trip?.startMileage == null) {
                Alert.alert('Start mileage needed', 'Enter the vehicle mileage in the Trip mileage card below, then start the journey.');
                return;
              }
              if (tripLoaded && nextStep.action === 'completed' && trip?.startMileage != null && trip?.endMileage == null) {
                Alert.alert('End mileage needed', 'Enter the vehicle mileage in the Trip mileage card below, then complete the transfer.');
                return;
              }
              if (nextStep.action === 'completed') {
                // Ask about expenses before finishing: every cost is logged, even one the rate covers.
                Alert.alert('Any expenses on this job?', 'Parking, tolls, congestion charge or anything else you paid for the journey must be logged before you finish.', [
                  { text: 'No expenses', onPress: () => handleProgress('completed', 'none') },
                  { text: 'All entered', onPress: () => handleProgress('completed', 'entered') },
                  { text: 'Add an expense', onPress: () => router.push('/(chauffeur)/expenses' as any) }
                ], { cancelable: true });
                return;
              }
              handleProgress(nextStep.action);
            }}
            disabled={isActionLoading}
            style={styles.actionBtn}
          />
        ) : (
          <View style={styles.completedNotice}>
            <Text style={styles.completedNoticeText}>
              {job.service_status === 'no_show'
                ? '⚠️ MARKED NO-SHOW — DISPATCH REVIEW PENDING'
                : '✓ TRANSFER COMPLETED'}
            </Text>
          </View>
        )}

        {job.service_status === 'planned' && (
          <SecondaryButton
            title="I CANNOT TAKE THIS TRANSFER"
            onPress={() => setDeclineVisible(true)}
            style={{ marginBottom: spacing.md }}
          />
        )}

        {/* Mileage and costs: recorded on every booking and used to work out extra time, extra miles, parking and tolls */}
        {['arrived', 'passenger_onboard', 'in_progress', 'completed'].includes(job.service_status) && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>TRIP MILEAGE</Text>
            {!tripLoaded ? (
              <Text style={styles.navSub}>Mileage could not be loaded. It needs a connection.</Text>
            ) : trip?.startMileage == null ? (
              <>
                <Text style={styles.navSub}>Read the vehicle mileage now and enter it before you start the journey.</Text>
                <TextInput style={[styles.textInput, { marginTop: spacing.xs }]} value={startMileage} onChangeText={setStartMileage} keyboardType="decimal-pad" placeholder="Start mileage (miles)" placeholderTextColor={colors.textSecondary} />
                <PrimaryButton
                  title={tripBusy ? 'SAVING...' : 'RECORD START MILEAGE'}
                  onPress={async () => { if (await tripCall('start', { start_mileage: Number(startMileage) })) setStartMileage(''); }}
                  disabled={tripBusy || !startMileage.trim()}
                  style={{ marginTop: spacing.sm }}
                />
              </>
            ) : (
              <>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Start mileage</Text>
                  <Text style={styles.infoValue}>{trip.startMileage}{trip.startedAt ? ` (${new Date(trip.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })})` : ''}</Text>
                </View>
                {trip.endMileage != null ? (
                  <>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>End mileage</Text>
                      <Text style={styles.infoValue}>{trip.endMileage}</Text>
                    </View>
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Distance driven</Text>
                      <Text style={styles.infoValue}>{trip.miles} miles</Text>
                    </View>
                    <Text style={styles.navSub}>Recorded. The office checks it and adds any extra charges. Contact the office to correct a figure.</Text>
                  </>
                ) : (
                  <>
                    <Text style={[styles.navSub, { marginTop: spacing.xs }]}>Parking and tolls you pay on this trip (pounds):</Text>
                    <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs }}>
                      <TextInput style={[styles.textInput, { flex: 1 }]} value={parkingPounds} onChangeText={setParkingPounds} keyboardType="decimal-pad" placeholder="Parking £" placeholderTextColor={colors.textSecondary} />
                      <TextInput style={[styles.textInput, { flex: 1 }]} value={tollPounds} onChangeText={setTollPounds} keyboardType="decimal-pad" placeholder="Tolls £" placeholderTextColor={colors.textSecondary} />
                    </View>
                    <SecondaryButton
                      title={tripBusy ? 'SAVING...' : 'SAVE PARKING AND TOLLS'}
                      onPress={() => tripCall('costs', { parking_pence: poundsToPence(parkingPounds), toll_pence: poundsToPence(tollPounds) }, 'Parking and tolls saved.')}
                      disabled={tripBusy}
                      style={{ marginTop: spacing.sm }}
                    />
                    <Text style={[styles.navSub, { marginTop: spacing.md }]}>At the end of the journey, read the mileage again:</Text>
                    <TextInput style={[styles.textInput, { marginTop: spacing.xs }]} value={endMileage} onChangeText={setEndMileage} keyboardType="decimal-pad" placeholder="End mileage (miles)" placeholderTextColor={colors.textSecondary} />
                    <PrimaryButton
                      title={tripBusy ? 'SAVING...' : 'RECORD END MILEAGE'}
                      onPress={async () => {
                        if (await tripCall('end', { end_mileage: Number(endMileage), parking_pence: poundsToPence(parkingPounds), toll_pence: poundsToPence(tollPounds) })) setEndMileage('');
                      }}
                      disabled={tripBusy || !endMileage.trim()}
                      style={{ marginTop: spacing.sm }}
                    />
                  </>
                )}
              </>
            )}
          </View>
        )}

        {/* Waiting (several sessions per job; does not change the ride status) */}
        {job.service_status !== 'completed' && job.service_status !== 'no_show' && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>WAITING</Text>
            {pendingSync > 0 && <Text style={{ color: colors.gold, fontSize: 12, marginBottom: spacing.xs }}>{pendingSync} update{pendingSync === 1 ? '' : 's'} waiting to send</Text>}
            {waiting?.active ? (
              <>
                <Text style={styles.navSub}>
                  Waiting since {new Date(waiting.active.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}
                  {waiting.active.pending ? ' (not sent yet)' : ''}. The journey status is unchanged.
                </Text>
                <PrimaryButton title={waitBusy ? 'PLEASE WAIT...' : 'END WAITING'} onPress={toggleWaiting} disabled={waitBusy} style={{ marginTop: spacing.sm }} />
              </>
            ) : WAIT_STAGES.includes(job.service_status) ? (
              <>
                <TextInput style={styles.textInput} value={waitReason} onChangeText={setWaitReason} placeholder="Why are you waiting? (optional)" placeholderTextColor={colors.textSecondary} />
                <TextInput style={[styles.textInput, { marginTop: spacing.xs }]} value={waitStop} onChangeText={setWaitStop} placeholder="Stop or place (optional)" placeholderTextColor={colors.textSecondary} />
                <SecondaryButton title={waitBusy ? 'PLEASE WAIT...' : 'START WAITING'} onPress={toggleWaiting} style={{ marginTop: spacing.sm }} />
              </>
            ) : (
              <Text style={styles.navSub}>Waiting can be started once you have arrived at the pickup.</Text>
            )}
            {(waiting?.sessions || []).filter((x: any) => x.status !== 'active').map((x: any) => (
              <View key={x.id} style={styles.infoRow}>
                <Text style={styles.infoLabel}>
                  {new Date(x.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}
                  {x.stopReference ? ` • ${x.stopReference}` : ''}
                </Text>
                <Text style={styles.infoValue}>{Math.floor((x.durationSeconds || 0) / 60)} min{x.waived ? ' (waived)' : ''}</Text>
              </View>
            ))}
          </View>
        )}

        {/* External Navigation Handoff */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>EXTERNAL NAVIGATION HANDOFF</Text>
          <Text style={styles.navSub}>
            {['planned', 'acknowledged', 'en_route', 'arrived'].includes(job.service_status) ? 'Navigate to the pickup in your installed navigation app:' : 'Navigate to the drop-off in your installed navigation app:'}
          </Text>
          <View style={styles.navButtonsRow}>
            <TouchableOpacity style={styles.navBtn} onPress={() => openNavigation('google')}>
              <Text style={styles.navBtnText}>GOOGLE MAPS</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => openNavigation('apple')}>
              <Text style={styles.navBtnText}>APPLE MAPS</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => openNavigation('waze')}>
              <Text style={styles.navBtnText}>WAZE</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Itinerary Timeline */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>ITINERARY TIMELINE</Text>
          <Text style={styles.pickupTime}>
            📅 {new Date(job.pickup_at).toLocaleTimeString('en-GB', {
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Europe/London'
            })} London Time • {new Date(job.pickup_at).toLocaleDateString('en-GB')}
          </Text>

          <View style={styles.stopItem}>
            <Text style={styles.stopDot}>◉</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopLabel}>PICKUP ADDRESS</Text>
              <Text style={styles.stopAddress}>{job.pickup_address}</Text>
            </View>
          </View>

          <View style={styles.routeLine} />

          <View style={styles.stopItem}>
            <Text style={[styles.stopDot, { color: colors.gold }]}>◎</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.stopLabel}>DESTINATION ADDRESS</Text>
              <Text style={styles.stopAddress}>{job.dropoff_address}</Text>
            </View>
          </View>
        </View>

        {/* Meeting Instructions (Especially Airport Arrivals) */}
        {job.airport_details && (
          <View style={[styles.card, { borderColor: colors.gold }]}>
            <Text style={styles.cardTitle}>MEETING & GREET INSTRUCTIONS</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Flight Number:</Text>
              <Text style={styles.infoValue}>{job.airport_details.flight_number || job.airport_details.flightNumber || 'N/A'}</Text>
            </View>
            {(job.airport_details.airportName || job.airport_details.airportPointName) ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Airport:</Text>
                <Text style={styles.infoValue}>{[job.airport_details.airportName, job.airport_details.airportPointName].filter(Boolean).join(' · ')}</Text>
              </View>
            ) : null}
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Arrival Terminal:</Text>
              <Text style={styles.infoValue}>{job.airport_details.terminal || 'Main'}</Text>
            </View>
            {job.airport_details.meet_and_greet_sign && (
              <View style={styles.signBox}>
                <Text style={styles.signLabel}>NAME BOARD / SIGNBOARD:</Text>
                <Text style={styles.signText}>"{job.airport_details.meet_and_greet_sign}"</Text>
              </View>
            )}
            {Array.isArray((job as any).services) && (job as any).services.length > 0 ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Services:</Text>
                <Text style={styles.infoValue}>{(job as any).services.map((sv: any) => sv.description || sv.name).join(', ')}</Text>
              </View>
            ) : null}
            {job.airport_details.airportPointInstructions ? <Text style={styles.infoSub}>{job.airport_details.airportPointInstructions}</Text> : null}
            <Text style={styles.infoSub}>
              Landing buffer: {job.airport_details.landing_buffer_minutes || 45} mins included after touchdown.
            </Text>
          </View>
        )}

        {/* Passenger Manifest & Contact */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>PASSENGER MANIFEST</Text>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Name:</Text>
            <Text style={styles.infoValue}>{job.passenger_name}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Capacity:</Text>
            <Text style={styles.infoValue}>
              {job.passengers} Pax • {job.large_suitcases || 0} Check-in • {job.cabin_bags || 0} Cabin
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Phone:</Text>
            <Text style={[styles.infoValue, { color: colors.gold }]}>{job.passenger_phone || 'None provided'}</Text>
          </View>
          {job.notes && (
            <View style={styles.notesBox}>
              <Text style={styles.notesLabel}>DISPATCH / PASSENGER NOTES:</Text>
              <Text style={styles.notesText}>{job.notes}</Text>
            </View>
          )}

          {/* Contact Actions */}
          <View style={styles.contactActionsRow}>
            {job.passenger_phone && (
              <TouchableOpacity
                style={styles.contactBtn}
                onPress={() => Linking.openURL(`tel:${job.passenger_phone}`)}
              >
                <Text style={styles.contactBtnText}>📞 CALL PASSENGER</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.contactBtn}
              onPress={() => Linking.openURL('tel:+442079460192')}
            >
              <Text style={styles.contactBtnText}>🚨 CALL DISPATCH</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Allocated Vehicle */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>ASSIGNED FLEET VEHICLE</Text>
          <Text style={styles.vehicleText}>
            {job.vehicle_registration || 'CC26 LUX'} • {job.vehicle_model || 'Mercedes-Benz S-Class'}
          </Text>
        </View>

        {/* Exception & Secondary Actions */}
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={styles.expenseBtn}
            onPress={() => router.push('/(chauffeur)/expenses')}
          >
            <Text style={styles.expenseBtnText}>LOG PARKING / TOLL EXPENSE</Text>
          </TouchableOpacity>

          {job.service_status !== 'completed' && job.service_status !== 'no_show' && (
            <TouchableOpacity
              style={styles.noShowBtn}
              onPress={() => setNoShowModalVisible(true)}
            >
              <Text style={styles.noShowBtnText}>MARK PASSENGER NO-SHOW</Text>
            </TouchableOpacity>
          )}
        </View>

        {!!job?.id && <ChatLink jobId={job.id} label="CHAT WITH THE CUSTOMER AND DISPATCH" />}

        {/* Recorded Service Milestones */}
        {job.events && job.events.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>RECORDED MILESTONES (AUDIT)</Text>
            {job.events.map((evt) => (
              <View key={evt.id} style={styles.eventItem}>
                <Text style={styles.eventType}>
                  {evt.event_type.replace('_', ' ').toUpperCase()}
                </Text>
                <Text style={styles.eventTime}>
                  {new Date(evt.occurred_at).toLocaleTimeString('en-GB', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    timeZone: 'Europe/London'
                  })}
                </Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Discard waiting at completion */}
      <Modal visible={discardVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Discard this waiting session</Text>
            <Text style={styles.modalDesc}>It will not be charged. Say why, for example if it was started by mistake. Dispatch can see this.</Text>
            <TextInput style={styles.textInput} value={discardNote} onChangeText={setDiscardNote} placeholder="Reason" placeholderTextColor={colors.textSecondary} multiline />
            <PrimaryButton title="DISCARD AND COMPLETE" onPress={() => completeWith('discard', discardNote)} disabled={isActionLoading || discardNote.trim().length < 3} style={{ marginTop: spacing.md }} />
            <SecondaryButton title="BACK" onPress={() => setDiscardVisible(false)} style={{ marginTop: spacing.sm }} />
          </View>
        </View>
      </Modal>

      {/* Decline Modal */}
      <Modal visible={declineVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Decline this transfer</Text>
            <Text style={styles.modalDesc}>
              Dispatch is told straight away and chooses another chauffeur. Please say why.
            </Text>
            <Text style={styles.inputLabel}>REASON</Text>
            <TextInput
              style={styles.textInput}
              value={declineReason}
              onChangeText={setDeclineReason}
              placeholder="e.g. Vehicle problem, cannot make the pickup time"
              placeholderTextColor={colors.textSecondary}
              multiline
              numberOfLines={3}
            />
            <PrimaryButton title="DECLINE TRANSFER" onPress={handleDecline} disabled={isActionLoading} style={{ marginTop: spacing.md, backgroundColor: colors.error }} />
            <SecondaryButton title="KEEP THIS TRANSFER" onPress={() => { setDeclineVisible(false); setDeclineReason(''); }} style={{ marginTop: spacing.sm }} />
          </View>
        </View>
      </Modal>

      {/* No-Show Review Modal */}
      <Modal visible={noShowModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Report Passenger No-Show</Text>
            <Text style={styles.modalDesc}>
              A no-show report opens an operational review task. GPS records, phone call logs, and airport landing times will be reviewed by dispatch.
            </Text>

            <Text style={styles.inputLabel}>CHAUFFEURS WAITING NOTES</Text>
            <TextInput
              style={styles.textInput}
              value={noShowNotes}
              onChangeText={setNoShowNotes}
              placeholder="e.g. Waited 45 mins at terminal. Contacted passenger 3 times with no answer."
              placeholderTextColor={colors.textSecondary}
              multiline
              numberOfLines={3}
            />

            <PrimaryButton
              title="SUBMIT NO-SHOW REPORT"
              onPress={handleConfirmNoShow}
              style={{ marginTop: spacing.md, backgroundColor: colors.error }}
            />
            <SecondaryButton
              title="CANCEL"
              onPress={() => {
                setNoShowModalVisible(false);
                setNoShowNotes('');
              }}
              style={{ marginTop: spacing.sm }}
            />
          </View>
        </View>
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl
  },
  errorText: {
    color: colors.error,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    textAlign: 'center'
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  statusLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  actionBtn: {
    minHeight: 52,
    marginBottom: spacing.lg
  },
  completedNotice: {
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderColor: '#4CAF50',
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginBottom: spacing.lg
  },
  completedNoticeText: {
    color: '#81C784',
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.sm
  },
  navSub: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    marginBottom: spacing.sm
  },
  navButtonsRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  navBtn: {
    flex: 1,
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 4
  },
  navBtnText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700'
  },
  pickupTime: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.md
  },
  stopItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm
  },
  stopDot: {
    color: colors.textSecondary,
    fontSize: 14
  },
  stopLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  stopAddress: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2
  },
  routeLine: {
    width: 2,
    height: 14,
    backgroundColor: colors.charcoalBorder,
    marginLeft: 6,
    marginVertical: 4
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4
  },
  infoLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13
  },
  infoValue: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  infoSub: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: spacing.xs,
    fontStyle: 'italic'
  },
  signBox: {
    backgroundColor: 'rgba(215, 182, 93, 0.1)',
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 4,
    padding: spacing.sm,
    marginVertical: spacing.sm
  },
  signLabel: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  signText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.serif,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2
  },
  notesBox: {
    backgroundColor: colors.charcoal,
    borderRadius: 4,
    padding: spacing.sm,
    marginTop: spacing.sm
  },
  notesLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700'
  },
  notesText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    marginTop: 2
  },
  contactActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md
  },
  contactBtn: {
    flex: 1,
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 4
  },
  contactBtnText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  vehicleText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '700'
  },
  actionsRow: {
    gap: spacing.sm,
    marginBottom: spacing.md
  },
  expenseBtn: {
    backgroundColor: colors.charcoalBorder,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 4
  },
  expenseBtnText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  noShowBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: colors.error,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: 4
  },
  noShowBtnText: {
    color: colors.error,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  eventItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  eventType: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  eventTime: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: spacing.gutter
  },
  modalContent: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg
  },
  modalTitle: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.serif,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  modalDesc: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: spacing.md
  },
  inputLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.xs
  },
  textInput: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    padding: spacing.md,
    textAlignVertical: 'top',
    minHeight: 80
  }
});
