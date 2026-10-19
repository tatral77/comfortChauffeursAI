import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useAuth } from '../../src/auth/AuthContext';
import { API_BASE_URL } from '../../src/api/client';

interface Shift {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_active: boolean;
}

interface LeaveRequest {
  id: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function ChauffeurAvailabilityScreen() {
  const { token } = useAuth();
  const router = useRouter();

  const [shifts, setShifts] = useState<Shift[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [status, setStatus] = useState<{ availability_status: string; availability_note: string | null } | null>(null);
  const [savingStatus, setSavingStatus] = useState(false);

  // Leave Request Modal
  const [modalVisible, setModalVisible] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchAvailability = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/availability`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        setShifts(data.shifts || []);
        setLeaveRequests(data.leave_requests || []);
        setStatus(data.status || null);
      }
    } catch {
      // offline
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchAvailability();
  }, [fetchAvailability]);

  const setMyStatus = async (next: 'available' | 'unavailable') => {
    if (!token) return;
    setSavingStatus(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/availability-status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ availability_status: next })
      });
      if (res.ok) {
        const data = await res.json();
        setStatus({ availability_status: data.availability_status, availability_note: data.availability_note });
      } else {
        const err = await res.json().catch(() => ({}));
        Alert.alert('Could not change status', err?.error?.message || err?.message || 'Please try again.');
      }
    } catch {
      Alert.alert('Network Error', 'Could not change your availability. Check your connection.');
    } finally {
      setSavingStatus(false);
    }
  };

  const handleSubmitLeave = async () => {
    if (!startDate.trim() || !endDate.trim() || !reason.trim()) {
      Alert.alert('Required Fields', 'Please specify start date, end date and reason.');
      return;
    }
    if (!token) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/leave-requests`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          start_date: startDate.trim(),
          end_date: endDate.trim(),
          reason: reason.trim()
        })
      });

      if (res.ok) {
        Alert.alert(
          'Leave Request Submitted',
          'Your leave request has been submitted to operations for roster approval.'
        );
        setModalVisible(false);
        setStartDate('');
        setEndDate('');
        setReason('');
        await fetchAvailability();
      } else {
        const err = await res.json().catch(() => ({ message: 'Submission failed' }));
        Alert.alert('Error', err.message);
      }
    } catch {
      Alert.alert('Network Error', 'Could not submit leave request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Availability & Leave"
        subtitle="Weekly Roster & Holiday Requests"
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Availability for new jobs */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>AVAILABLE FOR NEW JOBS</Text>
          <Text style={styles.emptyText}>
            {status?.availability_status === 'unavailable'
              ? 'You are marked unavailable. Dispatch will not offer you new jobs unless an administrator overrides it.'
              : 'You are available. Dispatch also checks your leave, existing jobs and travel time before choosing you.'}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.requestBtn, { marginTop: spacing.sm, alignSelf: 'flex-start' }]}
            disabled={savingStatus || !status}
            onPress={() => setMyStatus(status?.availability_status === 'unavailable' ? 'available' : 'unavailable')}
          >
            <Text style={styles.requestBtnText}>
              {savingStatus ? 'SAVING...' : status?.availability_status === 'unavailable' ? 'MARK MYSELF AVAILABLE' : 'MARK MYSELF UNAVAILABLE'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Weekly Shifts Roster */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>WEEKLY SHIFT ROSTER</Text>
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.gold} />
          ) : shifts.length === 0 ? (
            <Text style={styles.emptyText}>Standard rotational roster managed by dispatch.</Text>
          ) : (
            shifts.map((s) => (
              <View key={s.id} style={styles.shiftRow}>
                <Text style={styles.dayText}>{DAYS[s.day_of_week] || `Day ${s.day_of_week}`}</Text>
                <Text style={[styles.timeText, !s.is_active && { color: colors.textSecondary }]}>
                  {s.is_active ? `${s.start_time} - ${s.end_time}` : 'OFF DUTY'}
                </Text>
              </View>
            ))
          )}
        </View>

        {/* Leave Requests & Actions */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>LEAVE REQUESTS</Text>
            <TouchableOpacity
              style={styles.requestBtn}
              onPress={() => setModalVisible(true)}
            >
              <Text style={styles.requestBtnText}>+ REQUEST LEAVE</Text>
            </TouchableOpacity>
          </View>

          {leaveRequests.length === 0 ? (
            <Text style={styles.emptyText}>No upcoming or historic leave requests.</Text>
          ) : (
            leaveRequests.map((lr) => {
              const statusColor =
                lr.status === 'approved' ? '#81C784' : lr.status === 'rejected' ? colors.error : colors.gold;
              return (
                <View key={lr.id} style={styles.leaveItem}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.leaveDates}>
                      {new Date(lr.start_date).toLocaleDateString('en-GB')} ➔ {new Date(lr.end_date).toLocaleDateString('en-GB')}
                    </Text>
                    <Text style={styles.leaveReason}>{lr.reason}</Text>
                  </View>
                  <View style={[styles.statusBadge, { borderColor: statusColor }]}>
                    <Text style={[styles.statusBadgeText, { color: statusColor }]}>
                      {lr.status.toUpperCase()}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <SecondaryButton
          title="BACK TO COCKPIT"
          onPress={() => router.back()}
          style={{ marginTop: spacing.md }}
        />
      </ScrollView>

      {/* Leave Request Modal */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Request Time Off / Leave</Text>
            <Text style={styles.modalDesc}>
              Approved leave automatically blocks scheduling during requested dates in dispatch reservation logic.
            </Text>

            <Text style={styles.inputLabel}>START DATE (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.textInput}
              value={startDate}
              onChangeText={setStartDate}
              placeholder="e.g. 2026-11-01"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={[styles.inputLabel, { marginTop: spacing.sm }]}>END DATE (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.textInput}
              value={endDate}
              onChangeText={setEndDate}
              placeholder="e.g. 2026-11-07"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={[styles.inputLabel, { marginTop: spacing.sm }]}>REASON FOR LEAVE</Text>
            <TextInput
              style={[styles.textInput, { minHeight: 60 }]}
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Annual leave holiday / medical appointment"
              placeholderTextColor={colors.textSecondary}
              multiline
            />

            <PrimaryButton
              title={isSubmitting ? 'SUBMITTING...' : 'SUBMIT LEAVE REQUEST'}
              onPress={handleSubmitLeave}
              disabled={isSubmitting}
              style={{ marginTop: spacing.md }}
            />
            <SecondaryButton
              title="CANCEL"
              onPress={() => setModalVisible(false)}
              style={{ marginTop: spacing.xs }}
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
  card: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm
  },
  cardTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  requestBtn: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.gold,
    borderRadius: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4
  },
  requestBtnText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700'
  },
  emptyText: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    paddingVertical: spacing.sm
  },
  shiftRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  dayText: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  timeText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  leaveItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  leaveDates: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '600'
  },
  leaveReason: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    marginTop: 2
  },
  statusBadge: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4
  },
  statusBadgeText: {
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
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
    padding: spacing.sm
  }
});
