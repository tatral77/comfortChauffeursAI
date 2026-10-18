import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { StatusChip } from '../../src/components/StatusChip';
import { EmptyState } from '../../src/components/EmptyState';
import { api } from '../../src/api/client';

export default function CustomerDocumentsScreen() {
  const router = useRouter();
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchDocs = async () => {
    try {
      const bookings = await api.getCustomerBookings();
      const allDocs: any[] = [];

      if (Array.isArray(bookings)) {
        for (const b of bookings) {
          if (Array.isArray(b.quotes)) {
            for (const q of b.quotes) {
              allDocs.push({
                id: q.id,
                bookingRef: b.publicReference,
                type: 'QUOTATION',
                title: `Quotation V${q.version_number || q.versionNumber}`,
                date: q.created_at || q.createdAt,
                status: q.status,
                amount: q.total_pence || q.totalPence,
                quoteId: q.id
              });
            }
          }
          if (b.status === 'confirmed') {
            allDocs.push({
              id: `rec-${b.id}`,
              bookingRef: b.publicReference,
              type: 'INVOICE_RECEIPT',
              title: `Commercial Reservation Confirmation`,
              date: b.submittedAt || b.created_at,
              status: 'confirmed',
              bookingRefTarget: b.publicReference
            });
          }
        }
      }

      setDocuments(allDocs);
    } catch {
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDocs();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDocs();
  };

  const formatMoney = (pence?: number) => {
    if (!pence) return '';
    return `£${(pence / 100).toFixed(2)}`;
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Documents & Billing"
        subtitle="Quotations, confirmations & VAT invoices"
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} />
        }
      >
        {loading ? (
          <View style={styles.loaderContainer}>
            <ActivityIndicator color={colors.gold} size="large" />
            <Text style={styles.loaderText}>Retrieving client documents...</Text>
          </View>
        ) : documents.length === 0 ? (
          <EmptyState
            title="No Documents Available"
            description="Your quotation sheets, invoices, and booking confirmations will be archived here once issued."
            actionTitle="RETURN TO DASHBOARD"
            onAction={() => router.back()}
          />
        ) : (
          documents.map((doc) => (
            <TouchableOpacity
              key={doc.id}
              style={styles.card}
              onPress={() => {
                if (doc.quoteId) {
                  router.push(`/(customer)/quotes/${doc.quoteId}` as any);
                } else if (doc.bookingRefTarget) {
                  router.push(`/(customer)/trip/${doc.bookingRefTarget}` as any);
                }
              }}
            >
              <View style={styles.cardHeader}>
                <View>
                  <Text style={styles.docType}>{doc.type}</Text>
                  <Text style={styles.docTitle}>{doc.title}</Text>
                  <Text style={styles.docRef}>Ref: {doc.bookingRef}</Text>
                </View>
                <StatusChip status={doc.status} />
              </View>

              <View style={styles.divider} />

              <View style={styles.footerRow}>
                <Text style={styles.dateText}>
                  {new Date(doc.date).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  })}
                </Text>
                {doc.amount ? (
                  <Text style={styles.amountText}>{formatMoney(doc.amount)}</Text>
                ) : (
                  <Text style={styles.viewLink}>View Record →</Text>
                )}
              </View>
            </TouchableOpacity>
          ))
        )}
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
  loaderContainer: {
    paddingVertical: spacing.xxxl,
    alignItems: 'center'
  },
  loaderText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.sm,
    marginTop: spacing.md
  },
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start'
  },
  docType: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 2
  },
  docTitle: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  docRef: {
    color: colors.textSecondary,
    fontSize: 11,
    marginTop: 2
  },
  divider: {
    height: 1,
    backgroundColor: colors.charcoalBorder,
    marginVertical: spacing.sm
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  dateText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs
  },
  amountText: {
    color: colors.gold,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  viewLink: {
    color: colors.gold,
    fontSize: 11,
    fontWeight: '700'
  }
});
