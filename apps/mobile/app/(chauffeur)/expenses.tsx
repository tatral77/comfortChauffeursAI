import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { useAuth } from '../../src/auth/AuthContext';
import { ChauffeurJob, getCachedJobs } from '../../src/storage/chauffeurOffline';
import { API_BASE_URL } from '../../src/api/client';

type ExpenseCategory = 'parking' | 'toll' | 'congestion_charge' | 'airport_dropoff' | 'other';

export default function ChauffeurExpensesScreen() {
  const { token } = useAuth();
  const router = useRouter();

  const [jobs, setJobs] = useState<ChauffeurJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('');
  const [category, setCategory] = useState<ExpenseCategory>('parking');
  const [amountPounds, setAmountPounds] = useState<string>('');
  const [receiptRef, setReceiptRef] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadJobs() {
      // Load cached jobs first
      const cached = await getCachedJobs();
      if (cached.length > 0) {
        setJobs(cached);
        setSelectedJobId(cached[0].id);
      }

      if (token) {
        try {
          const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/jobs`, {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/json'
            }
          });
          if (res.ok) {
            const list: ChauffeurJob[] = await res.json();
            setJobs(list);
            if (list.length > 0 && !selectedJobId) {
              setSelectedJobId(list[0].id);
            }
          }
        } catch {
          // fallback
        } finally {
          setIsLoading(false);
        }
      } else {
        setIsLoading(false);
      }
    }
    loadJobs();
  }, [token, selectedJobId]);

  const handleSubmit = async () => {
    if (!selectedJobId) {
      Alert.alert('Selection Required', 'Please select an assigned transfer.');
      return;
    }
    const parsedAmount = parseFloat(amountPounds);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      Alert.alert('Valid Amount Required', 'Please enter a valid expense amount in GBP (£).');
      return;
    }
    if (!token) return;

    const amountPence = Math.round(parsedAmount * 100);

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/v1/chauffeur/expenses`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          job_id: selectedJobId,
          category,
          amount_pence: amountPence,
          receipt_reference: receiptRef.trim() || undefined
        })
      });

      if (res.ok) {
        Alert.alert(
          'Expense Submitted',
          `£${parsedAmount.toFixed(2)} for ${category.replace('_', ' ')} logged successfully. It has been queued for operations audit and review.`,
          [{ text: 'Continue', onPress: () => router.replace('/(chauffeur)') }]
        );
      } else {
        const err = await res.json().catch(() => ({ message: 'Failed to record expense' }));
        Alert.alert('Error', err.message);
      }
    } catch {
      Alert.alert('Network Error', 'Could not submit expense. Check connection and retry.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const categories: { key: ExpenseCategory; label: string }[] = [
    { key: 'parking', label: 'Parking' },
    { key: 'congestion_charge', label: 'Congestion / ULEZ' },
    { key: 'airport_dropoff', label: 'Airport Barrier' },
    { key: 'toll', label: 'Road / Tunnel Toll' },
    { key: 'other', label: 'Other' }
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Log Transfer Expense"
        subtitle="Parking, Tolls & Operational Disbursements"
        showRoleBadge
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Job Selection */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>LINK TO ASSIGNED TRANSFER</Text>
          {isLoading ? (
            <ActivityIndicator size="small" color={colors.gold} />
          ) : jobs.length === 0 ? (
            <Text style={styles.emptyNotice}>No assigned transfers found to associate expense with.</Text>
          ) : (
            <View style={styles.jobList}>
              {jobs.map((j) => {
                const isSelected = j.id === selectedJobId;
                return (
                  <TouchableOpacity
                    key={j.id}
                    style={[styles.jobOption, isSelected && styles.jobOptionSelected]}
                    onPress={() => setSelectedJobId(j.id)}
                  >
                    <Text style={[styles.jobRef, isSelected && { color: colors.gold }]}>
                      REF: {j.booking_reference}
                    </Text>
                    <Text style={styles.jobRoute} numberOfLines={1}>
                      {j.pickup_address} ➔ {j.dropoff_address}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* Category Selection */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>EXPENSE CATEGORY</Text>
          <View style={styles.catGrid}>
            {categories.map((c) => {
              const isSelected = category === c.key;
              return (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.catBtn, isSelected && styles.catBtnSelected]}
                  onPress={() => setCategory(c.key)}
                >
                  <Text style={[styles.catBtnText, isSelected && { color: colors.gold }]}>
                    {c.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Amount & Receipt Reference */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>DISBURSEMENT AMOUNT</Text>

          <Text style={styles.inputLabel}>AMOUNT (£ GBP)</Text>
          <TextInput
            style={styles.amountInput}
            value={amountPounds}
            onChangeText={setAmountPounds}
            placeholder="e.g. 15.00"
            placeholderTextColor={colors.textSecondary}
            keyboardType="decimal-pad"
          />

          <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>RECEIPT / TICKET REFERENCE</Text>
          <TextInput
            style={styles.textInput}
            value={receiptRef}
            onChangeText={setReceiptRef}
            placeholder="e.g. Terminal 5 Short Stay Ticket #98124"
            placeholderTextColor={colors.textSecondary}
          />

          <Text style={styles.auditNotice}>
            ℹ️ All chauffeur expenses require audit review before reimbursement. Scoped to the linked booking only.
          </Text>
        </View>

        <PrimaryButton
          title={isSubmitting ? 'SUBMITTING EXPENSE...' : 'LOG EXPENSE FOR REVIEW'}
          onPress={handleSubmit}
          disabled={isSubmitting}
          style={{ marginBottom: spacing.md }}
        />

        <SecondaryButton
          title="BACK TO COCKPIT"
          onPress={() => router.back()}
        />
      </ScrollView>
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
  cardTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.sm
  },
  emptyNotice: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13
  },
  jobList: {
    gap: spacing.xs
  },
  jobOption: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    padding: spacing.sm
  },
  jobOptionSelected: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.08)'
  },
  jobRef: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    fontWeight: '700'
  },
  jobRoute: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: 2
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm
  },
  catBtn: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minWidth: '45%',
    alignItems: 'center'
  },
  catBtnSelected: {
    borderColor: colors.gold,
    backgroundColor: 'rgba(215, 182, 93, 0.08)'
  },
  catBtnText: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '600'
  },
  inputLabel: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: spacing.xs
  },
  amountInput: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 22,
    fontWeight: '700',
    padding: spacing.md
  },
  textInput: {
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    padding: spacing.md
  },
  auditNotice: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 11,
    marginTop: spacing.md,
    lineHeight: 16
  }
});
