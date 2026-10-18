import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';
import { StatusChip } from './StatusChip';

export interface QuoteBreakdownProps {
  quote: {
    id: string;
    versionNumber: number;
    status: string;
    currency: string;
    totalPence: number;
    subtotalPence?: number;
    vatPence?: number;
    discountPence?: number;
    inclusions?: string[];
    exclusions?: string[];
    termsAndConditions?: string;
    expiresAt?: string;
    lines?: Array<{
      description: string;
      unitPricePence: number;
      quantity: number;
      totalPricePence: number;
    }>;
  };
  onAccept?: () => void;
  onDecline?: () => void;
  isProcessing?: boolean;
}

export function QuoteBreakdown({
  quote,
  onAccept,
  onDecline,
  isProcessing = false
}: QuoteBreakdownProps) {
  const formatMoney = (pence: number, currency: string = 'GBP') => {
    const symbol = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '$';
    return `${symbol}${(pence / 100).toFixed(2)}`;
  };

  const isIssued = quote.status === 'issued';
  const isAccepted = quote.status === 'accepted';
  const isSuperseded = quote.status === 'superseded';
  const isExpired = quote.status === 'expired' || (quote.expiresAt && new Date(quote.expiresAt) < new Date());

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.sectionHeader}>OFFICIAL QUOTATION (V{quote.versionNumber})</Text>
          <Text style={styles.totalAmount}>
            {formatMoney(quote.totalPence, quote.currency)}
          </Text>
        </View>
        <StatusChip status={quote.status} />
      </View>

      {quote.lines && quote.lines.length > 0 && (
        <View style={styles.linesSection}>
          <Text style={styles.linesTitle}>ITEMISED SPECIFICATION</Text>
          {quote.lines.map((line, idx) => (
            <View key={idx} style={styles.lineItem}>
              <View style={styles.lineDescCol}>
                <Text style={styles.lineDesc}>{line.description}</Text>
                {line.quantity > 1 && (
                  <Text style={styles.lineQty}>
                    Qty: {line.quantity} × {formatMoney(line.unitPricePence, quote.currency)}
                  </Text>
                )}
              </View>
              <Text style={styles.linePrice}>
                {formatMoney(line.totalPricePence, quote.currency)}
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={styles.summaryBox}>
        {quote.subtotalPence !== undefined && (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>{formatMoney(quote.subtotalPence, quote.currency)}</Text>
          </View>
        )}
        {quote.vatPence !== undefined && quote.vatPence > 0 && (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>VAT (20%)</Text>
            <Text style={styles.summaryValue}>{formatMoney(quote.vatPence, quote.currency)}</Text>
          </View>
        )}
        {quote.discountPence !== undefined && quote.discountPence > 0 && (
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Promotional Discount</Text>
            <Text style={[styles.summaryValue, styles.discountText]}>
              -{formatMoney(quote.discountPence, quote.currency)}
            </Text>
          </View>
        )}
        <View style={[styles.summaryRow, styles.finalRow]}>
          <Text style={styles.finalLabel}>Total Balance Payable</Text>
          <Text style={styles.finalValue}>{formatMoney(quote.totalPence, quote.currency)}</Text>
        </View>
      </View>

      {quote.inclusions && quote.inclusions.length > 0 && (
        <View style={styles.bulletSection}>
          <Text style={styles.bulletTitle}>INCLUDED IN QUOTE</Text>
          {quote.inclusions.map((inc, i) => (
            <Text key={i} style={styles.bulletText}>✓ {inc}</Text>
          ))}
        </View>
      )}

      {isSuperseded && (
        <View style={styles.warningBox}>
          <Text style={styles.warningTitle}>⚠️ QUOTATION SUPERSEDED</Text>
          <Text style={styles.warningBody}>
            A newer revision of this quotation has been issued by operations. This superseded version cannot be accepted.
          </Text>
        </View>
      )}

      {isExpired && !isSuperseded && !isAccepted && (
        <View style={styles.warningBox}>
          <Text style={styles.warningTitle}>⚠️ QUOTATION EXPIRED</Text>
          <Text style={styles.warningBody}>
            The validity window for this quote has elapsed. Please request an updated quote from concierge.
          </Text>
        </View>
      )}

      {isAccepted && (
        <View style={styles.acceptedBox}>
          <Text style={styles.acceptedTitle}>✓ QUOTATION ACCEPTED</Text>
          <Text style={styles.acceptedBody}>
            This quotation has been confirmed. Your itinerary is locked into the dispatch schedule.
          </Text>
        </View>
      )}

      {isIssued && !isExpired && (
        <View style={styles.actionRow}>
          {isProcessing ? (
            <ActivityIndicator color={colors.gold} size="small" style={{ marginVertical: spacing.md }} />
          ) : (
            <>
              {onAccept && (
                <PrimaryButton
                  title="ACCEPT QUOTATION & CONFIRM"
                  onPress={onAccept}
                  style={styles.actionBtn}
                />
              )}
              {onDecline && (
                <SecondaryButton
                  title="DECLINE"
                  onPress={onDecline}
                  style={styles.declineBtn}
                />
              )}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.charcoalCard,
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md
  },
  sectionHeader: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 4
  },
  totalAmount: {
    color: colors.white,
    fontFamily: typography.fontFamily.serif,
    fontSize: typography.fontSize.screenTitle,
    fontWeight: '700'
  },
  linesSection: {
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    paddingTop: spacing.sm,
    marginBottom: spacing.sm
  },
  linesTitle: {
    color: colors.textMuted,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: spacing.xs
  },
  lineItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.charcoalBorder
  },
  lineDescCol: {
    flex: 1,
    marginRight: spacing.sm
  },
  lineDesc: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  lineQty: {
    color: colors.textSecondary,
    fontSize: 10,
    marginTop: 2
  },
  linePrice: {
    color: colors.goldLight,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  summaryBox: {
    backgroundColor: colors.charcoalSurface,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3
  },
  summaryLabel: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs
  },
  summaryValue: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    fontWeight: '600'
  },
  discountText: {
    color: colors.success
  },
  finalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    paddingTop: 6,
    marginTop: 4
  },
  finalLabel: {
    color: colors.gold,
    fontSize: typography.fontSize.xs,
    fontWeight: '700'
  },
  finalValue: {
    color: colors.gold,
    fontSize: typography.fontSize.body,
    fontWeight: '700'
  },
  bulletSection: {
    marginBottom: spacing.sm
  },
  bulletTitle: {
    color: colors.goldLight,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4
  },
  bulletText: {
    color: colors.textSecondary,
    fontSize: typography.fontSize.xs,
    marginBottom: 2
  },
  warningBox: {
    backgroundColor: '#3D251E',
    borderWidth: 1,
    borderColor: '#7A3525',
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginVertical: spacing.sm
  },
  warningTitle: {
    color: '#FFA185',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2
  },
  warningBody: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  acceptedBox: {
    backgroundColor: '#1B3828',
    borderWidth: 1,
    borderColor: '#2D6A4F',
    borderRadius: layout.cardBorderRadius,
    padding: spacing.sm,
    marginVertical: spacing.sm
  },
  acceptedTitle: {
    color: '#80E5A5',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2
  },
  acceptedBody: {
    color: colors.white,
    fontSize: typography.fontSize.xs,
    lineHeight: 18
  },
  actionRow: {
    marginTop: spacing.md,
    gap: spacing.sm
  },
  actionBtn: {
    width: '100%'
  },
  declineBtn: {
    width: '100%'
  }
});
