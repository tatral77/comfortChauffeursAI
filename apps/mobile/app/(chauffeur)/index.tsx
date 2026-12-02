import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { StatusChip } from '../../src/components/StatusChip';
import { useAuth } from '../../src/auth/AuthContext';
import {
  ChauffeurJob,
  QueuedOperationalEvent,
  getCachedJobs,
  saveCachedJobs,
  queueOperationalEvent,
  getPendingEvents,
  getRejectedEvents,
  dismissRejectedEvent,
  replayEventQueue
} from '../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../src/api/client';

export default function ChauffeurTodayScreen() {
  const { user, token } = useAuth();
  const router = useRouter();

  const [jobs, setJobs] = useState<ChauffeurJob[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingEvents, setPendingEvents] = useState<QueuedOperationalEvent[]>([]);
  const [rejectedEvents, setRejectedEvents] = useState<QueuedOperationalEvent[]>([]);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  // No-Show Modal state
  const [noShowModalVisible, setNoShowModalVisible] = useState(false);
  const [noShowNotes, setNoShowNotes] = useState('');
  const [targetJobId, setTargetJobId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    // 1. Load cached state first for immediate offline rendering
    const cached = await getCachedJobs();
    if (cached.length > 0) {
      setJobs(cached);
    }
    const pending = await getPendingEvents();
    setPendingEvents(pending);
    const rejected = await getRejectedEvents();
    setRejectedEvents(rejected);

    // 2. Fetch fresh from server if online
    if (token) {
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json'
          }
        });
        if (res.ok) {
          const data: ChauffeurJob[] = await res.json();
          setJobs(data);
          await saveCachedJobs(data);
          setLastSyncTime(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
        }
      } catch {
        // Offline; keep cached state
      }
    }
    setIsLoading(false);
  }, [token]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await triggerSync();
    await loadData();
    setIsRefreshing(false);
  };

  const triggerSync = async () => {
    if (!token) return;
    setIsSyncing(true);
    try {
      const result = await replayEventQueue(token);
      if (result.rejectedCount > 0) {
        Alert.alert(
          'Reassignment Notice',
          `${result.rejectedCount} operational action(s) could not be synced because the transfer was reassigned or modified by operations.`
        );
      }
      const pending = await getPendingEvents();
      setPendingEvents(pending);
      const rejected = await getRejectedEvents();
      setRejectedEvents(rejected);
    } catch {
      // offline
    } finally {
      setIsSyncing(false);
    }
  };

  const handleProgressJob = async (job: ChauffeurJob, nextAction: QueuedOperationalEvent['action']) => {
    if (!token) return;

    // Try online execution first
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
            occurred_at: new Date().toISOString()
          })
        }
      );

      if (res.ok) {
        await loadData();
        return;
      } else if (res.status === 403) {
        Alert.alert('Access Revoked', 'This transfer has been reassigned or cancelled by operations.');
        await loadData();
        return;
      }
    } catch {
      // Network unreachable: queue offline event safely
      await queueOperationalEvent(job.id, job.booking_reference, nextAction);
      Alert.alert(
        'Action Saved Offline',
        `Network unavailable. '${nextAction.replace('_', ' ').toUpperCase()}' recorded locally and will sync once connectivity returns.`
      );
      await loadData();
    }
  };

  const handleConfirmNoShow = async () => {
    if (!targetJobId || !token) return;
    const currentJob = jobs.find((j) => j.id === targetJobId);
    if (!currentJob) return;

    try {
      const res = await fetch(
        `${API_BASE_URL}/api/v1/chauffeur/jobs/${targetJobId}/actions/no_show`,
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
      } else {
        const err = await res.json().catch(() => ({ message: 'Could not record no-show' }));
        Alert.alert('Notice', err.message);
      }
    } catch {
      await queueOperationalEvent(targetJobId, currentJob.booking_reference, 'no_show', {
        notes: noShowNotes
      });
      Alert.alert('Offline Recorded', 'No-show report queued offline.');
    } finally {
      setNoShowModalVisible(false);
      setNoShowNotes('');
      setTargetJobId(null);
      await loadData();
    }
  };

  // Determine active/next job
  const activeJob = jobs.find((j) => ['en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(j.service_status))
    || jobs.find((j) => ['planned', 'acknowledged'].includes(j.service_status))
    || jobs[0];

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

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Today's Cockpit"
        subtitle={`Chauffeur: ${user?.fullName || 'Active Driver'}`}
        showRoleBadge
      />

      {/* Offline / Sync Banner */}
      {pendingEvents.length > 0 && (
        <View style={styles.syncBanner}>
          <Text style={styles.syncText}>
            ⚡ {pendingEvents.length} operational event(s) queued offline.
          </Text>
          <TouchableOpacity onPress={triggerSync} disabled={isSyncing} style={styles.syncBtn}>
            {isSyncing ? (
              <ActivityIndicator size="small" color={colors.charcoal} />
            ) : (
              <Text style={styles.syncBtnText}>SYNC NOW</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {/* Rejected Events Banner */}
      {rejectedEvents.map((rej) => (
        <View key={rej.eventId} style={styles.rejectedBanner}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rejectedTitle}>⚠️ Action Rejected by Operations</Text>
            <Text style={styles.rejectedDetail}>
              {rej.bookingReference} ({rej.action}): {rej.rejectionReason}
            </Text>
          </View>
          <TouchableOpacity
            onPress={async () => {
              await dismissRejectedEvent(rej.eventId);
              const remaining = await getRejectedEvents();
              setRejectedEvents(remaining);
            }}
            style={styles.dismissBtn}
          >
            <Text style={styles.dismissBtnText}>DISMISS</Text>
          </TouchableOpacity>
        </View>
      ))}

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        {/* Allocated Vehicle & Daily Checklist Card */}
        <View style={styles.vehicleCard}>
          <View style={styles.vehicleRow}>
            <View style={styles.vehicleText}>
              <Text style={styles.vehiclePre}>ALLOCATED FLEET VEHICLE</Text>
              <Text style={styles.vehicleReg} numberOfLines={2}>
                {activeJob?.vehicle_registration
                  ? `${activeJob.vehicle_registration}${activeJob.vehicle_model ? ` • ${activeJob.vehicle_model}` : ''}`
                  : 'Shown with your next job'}
              </Text>
            </View>
            <View style={styles.vehicleStatus}>
              <StatusChip status="active" label="IN SERVICE" />
            </View>
          </View>
          <View style={styles.vehicleActionsRow}>
            <TouchableOpacity
              style={styles.checklistLink}
              onPress={() => router.push('/(chauffeur)/vehicle-check')}
            >
              <Text style={styles.checklistLinkText}>📋 PRE-SERVICE CHECKLIST</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.defectLink}
              onPress={() => router.push('/(chauffeur)/defects')}
            >
              <Text style={styles.defectLinkText}>⚠️ REPORT DEFECT</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Active / Next Assigned Transfer */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {activeJob && ['en_route', 'arrived', 'passenger_onboard', 'in_progress'].includes(activeJob.service_status)
              ? 'Active In-Progress Transfer'
              : 'Next Scheduled Transfer'}
          </Text>
          {lastSyncTime && <Text style={styles.lastSync}>Synced {lastSyncTime}</Text>}
        </View>

        {isLoading ? (
          <ActivityIndicator size="large" color={colors.gold} style={{ marginVertical: 40 }} />
        ) : !activeJob ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No Assigned Transfers Today</Text>
            <Text style={styles.emptySubtitle}>
              You have no active transfers scheduled at this time. Operations dispatch will notify you upon assignment.
            </Text>
            <SecondaryButton
              title="VIEW ALL JOBS"
              onPress={() => router.push('/(chauffeur)/jobs')}
              style={{ marginTop: spacing.md }}
            />
          </View>
        ) : (
          <View style={styles.jobCard}>
            <View style={styles.jobHeader}>
              <View>
                <Text style={styles.jobRef}>REF: {activeJob.booking_reference}</Text>
                <Text style={styles.serviceType}>
                  {activeJob.service_type?.replace('-', ' ').toUpperCase()}
                </Text>
              </View>
              <StatusChip status={activeJob.service_status as any} />
            </View>

            <Text style={styles.pickupTime}>
              📅 {new Date(activeJob.pickup_at).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Europe/London'
              })} London Time • {new Date(activeJob.pickup_at).toLocaleDateString('en-GB')}
            </Text>

            {/* Route */}
            <View style={styles.routeSection}>
              <View style={styles.stopItem}>
                <Text style={styles.stopDot}>◉</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stopLabel}>PICKUP LOCATION</Text>
                  <Text style={styles.stopAddress}>{activeJob.pickup_address}</Text>
                </View>
              </View>

              <View style={styles.routeLine} />

              <View style={styles.stopItem}>
                <Text style={[styles.stopDot, { color: colors.gold }]}>◎</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stopLabel}>DESTINATION</Text>
                  <Text style={styles.stopAddress}>{activeJob.dropoff_address}</Text>
                </View>
              </View>
            </View>

            {/* Airport details if applicable */}
            {activeJob.airport_details?.flight_number && (
              <View style={styles.airportBox}>
                <Text style={styles.airportLabel}>AIRPORT ARRIVAL DETAILS</Text>
                <Text style={styles.airportText}>
                  Flight: {activeJob.airport_details.flight_number} • Terminal: {activeJob.airport_details.terminal || 'Main'}
                </Text>
                {activeJob.airport_details.meet_and_greet_sign && (
                  <Text style={styles.airportSign}>
                    Signboard: "{activeJob.airport_details.meet_and_greet_sign}"
                  </Text>
                )}
              </View>
            )}

            {/* Passenger Manifest */}
            <View style={styles.passengerBox}>
              <View style={{ flex: 1 }}>
                <Text style={styles.passengerLabel}>PASSENGER</Text>
                <Text style={styles.passengerName}>
                  {activeJob.passenger_name} ({activeJob.passengers} Pax • {activeJob.large_suitcases || 0} Bags)
                </Text>
                <Text style={styles.passengerPhone}>Contact: {activeJob.passenger_phone || 'Supplied via concierge'}</Text>
              </View>
            </View>

            {/* Stationary Primary Action Button */}
            {getNextAction(activeJob.service_status) ? (
              <PrimaryButton
                title={getNextAction(activeJob.service_status)!.label}
                onPress={() => handleProgressJob(activeJob, getNextAction(activeJob.service_status)!.action)}
                style={styles.largeStationaryBtn}
              />
            ) : (
              <View style={styles.completedNotice}>
                <Text style={styles.completedNoticeText}>✓ TRANSFER FINISHED</Text>
              </View>
            )}

            {/* Secondary Controls (Stationary Ergonomics) */}
            <View style={styles.secondaryControlsRow}>
              <TouchableOpacity
                style={styles.detailBtn}
                onPress={() => router.push(`/(chauffeur)/job/${activeJob.id}`)}
              >
                <Text style={styles.detailBtnText}>FULL DETAILS</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.expenseBtn}
                onPress={() => router.push('/(chauffeur)/expenses')}
              >
                <Text style={styles.expenseBtnText}>LOG EXPENSE</Text>
              </TouchableOpacity>

              {activeJob.service_status !== 'completed' && activeJob.service_status !== 'no_show' && (
                <TouchableOpacity
                  style={styles.noShowBtn}
                  onPress={() => {
                    setTargetJobId(activeJob.id);
                    setNoShowModalVisible(true);
                  }}
                >
                  <Text style={styles.noShowBtnText}>NO-SHOW</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* No-Show Review Modal */}
      <Modal visible={noShowModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Report Passenger No-Show</Text>
            <Text style={styles.modalDesc}>
              A no-show report requires authorised operations review. GPS and communication records will be verified prior to any billing resolution.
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
  syncBanner: {
    backgroundColor: colors.gold,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  syncText: {
    color: colors.charcoal,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700',
    flex: 1
  },
  syncBtn: {
    backgroundColor: colors.charcoal,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: 4
  },
  syncBtnText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  rejectedBanner: {
    backgroundColor: '#381A1A',
    borderBottomWidth: 1,
    borderBottomColor: colors.error,
    padding: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  rejectedTitle: {
    color: '#FF8888',
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700'
  },
  rejectedDetail: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    marginTop: 2
  },
  dismissBtn: {
    backgroundColor: colors.charcoalBorder,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 4,
    marginLeft: spacing.sm
  },
  dismissBtnText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '600'
  },
  vehicleCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  vehicleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm
  },
  vehicleText: { flex: 1, minWidth: 0 },
  vehicleStatus: { flexShrink: 0 },
  vehiclePre: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1
  },
  vehicleReg: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2
  },
  vehicleActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    paddingTop: spacing.sm
  },
  checklistLink: {
    flex: 1,
    backgroundColor: colors.charcoalBorder,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 4
  },
  checklistLinkText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  defectLink: {
    flex: 1,
    backgroundColor: colors.charcoalBorder,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 4
  },
  defectLinkText: {
    color: '#FF8888',
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md
  },
  sectionTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.headingCompact,
    letterSpacing: 0.5
  },
  lastSync: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12
  },
  emptyCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.xl,
    alignItems: 'center'
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.serif,
    fontSize: 18,
    fontWeight: '700',
    marginBottom: spacing.xs
  },
  emptySubtitle: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20
  },
  jobCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.lg,
    marginBottom: spacing.lg
  },
  jobHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.xs
  },
  jobRef: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 16,
    fontWeight: '700'
  },
  serviceType: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5
  },
  pickupTime: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: spacing.md
  },
  routeSection: {
    backgroundColor: colors.charcoal,
    borderRadius: 6,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  stopItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm
  },
  stopDot: {
    color: colors.textSecondary,
    fontSize: 16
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
    height: 16,
    backgroundColor: colors.charcoalBorder,
    marginLeft: 7,
    marginVertical: 4
  },
  airportBox: {
    backgroundColor: 'rgba(215, 182, 93, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(215, 182, 93, 0.2)',
    borderRadius: 6,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  airportLabel: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  airportText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2
  },
  airportSign: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4
  },
  passengerBox: {
    backgroundColor: colors.charcoal,
    borderRadius: 6,
    padding: spacing.md,
    marginBottom: spacing.lg
  },
  passengerLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  passengerName: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 2
  },
  passengerPhone: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    marginTop: 2
  },
  largeStationaryBtn: {
    minHeight: 52,
    marginBottom: spacing.md
  },
  completedNotice: {
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderColor: '#4CAF50',
    borderWidth: 1,
    borderRadius: 6,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginBottom: spacing.md
  },
  completedNoticeText: {
    color: '#81C784',
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1
  },
  secondaryControlsRow: {
    flexDirection: 'row',
    gap: spacing.sm
  },
  detailBtn: {
    flex: 1,
    backgroundColor: colors.charcoalBorder,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 4
  },
  detailBtnText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  },
  expenseBtn: {
    flex: 1,
    backgroundColor: colors.charcoalBorder,
    paddingVertical: 10,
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
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 4
  },
  noShowBtnText: {
    color: colors.error,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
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
