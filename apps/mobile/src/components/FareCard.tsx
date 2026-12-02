import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { api } from '../api/client';

export const gbp = (pence: number) => `£${(pence / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Where the hosted payment page lives (the website). Set EXPO_PUBLIC_WEB_URL for staging or local builds. */
export const WEB_BASE_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://comfortchauffeur.com').replace(/\/+$/, '');

export interface FareLine { label: string; amountPence: number }
export interface LaterService { vatIncluded?: boolean; code: string; name: string; description?: string; unitPence: number; quantity: number; perPassenger: boolean; netPence: number; vatPence: number; totalPence: number }
export interface FareResult {
  available: boolean;
  miles?: number;
  minutes?: number;
  returnJourney?: boolean;
  includedMiles?: number;
  netPence?: number;
  vatPence?: number;
  totalPence?: number;
  vatRatePercent?: number;
  lines?: FareLine[];
  laterServices?: LaterService[];
  servicesTotalPence?: number;
  grandTotalPence?: number;
  laterCharges?: {
    waitingFreeMinutes: number;
    waitingIncrementMinutes: number;
    waitingPerIncrementPence: number;
    hourlyRatePence: number;
    perMilePence: number;
    includedMilesPerHour: number;
  } | null;
}

/** The services the customer chose, with what each costs, and the fare plus services. Only the fare is due now. */
export function ServicesSummary({ services, fareTotalPence, grandTotalPence }: { services: LaterService[]; fareTotalPence: number; grandTotalPence?: number }) {
  if (!services.length) return null;
  const total = services.reduce((s, x) => s + x.totalPence, 0);
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>SERVICES YOU CHOSE (CHARGED AFTER YOUR JOURNEY)</Text>
      {services.map((x) => (
        <View key={x.code} style={{ marginBottom: 4 }}>
          <View style={styles.row}>
            <Text style={[styles.key, { flex: 1, paddingRight: 8, color: colors.white }]}>{x.description || x.name}</Text>
            <Text style={styles.val}>{gbp(x.totalPence)}</Text>
          </View>
          <Text style={styles.noticeFoot}>{x.vatIncluded ? 'VAT included in this price' : `${gbp(x.netPence)} + VAT ${gbp(x.vatPence)}`}</Text>
        </View>
      ))}
      <View style={styles.row}><Text style={styles.key}>Services total</Text><Text style={styles.val}>{gbp(total)}</Text></View>
      <View style={[styles.row, styles.rowTop]}><Text style={styles.total}>Fare plus services</Text><Text style={styles.total}>{gbp(grandTotalPence ?? fareTotalPence + total)}</Text></View>
      <Text style={styles.noticeFoot}>You pay the fare ({gbp(fareTotalPence)}) now or later. The services are charged after your journey.</Text>
    </View>
  );
}

/** Plain-English notice about the charges that follow the journey, with the rates. */
export function LaterChargesNotice({ later, hourly, services, vatRatePercent }: { later?: FareResult['laterCharges']; hourly?: boolean; services?: LaterService[]; vatRatePercent?: number }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeTitle}>CHARGED AFTER YOUR JOURNEY, NOT INCLUDED ABOVE</Text>
      {!hourly && (
        <Text style={styles.noticeLine}>
          • Waiting time{later ? `: the first ${later.waitingFreeMinutes} minutes are free, then ${gbp(later.waitingPerIncrementPence)} (plus VAT) for every ${later.waitingIncrementMinutes} minutes` : ''}.
        </Text>
      )}
      {hourly && later ? (
        <Text style={styles.noticeLine}>
          • Time beyond your booked hours at {gbp(later.hourlyRatePence)} an hour (plus VAT), and miles beyond {later.includedMilesPerHour} per hour at {gbp(later.perMilePence)} a mile (plus VAT).
        </Text>
      ) : null}
      <Text style={styles.noticeLine}>• Parking and any tolls or road charges, at the cost incurred.</Text>
      {(!services || services.length === 0) && <Text style={styles.noticeLine}>• Any services you add (such as meet and greet or the Windsor Suite), priced per passenger, plus VAT.</Text>}
      <Text style={styles.noticeFoot}>
        You can pay the fare now or later. Anything added after the journey is itemised, shown with VAT where it applies, and sent to you to pay in the app or by a payment link.
      </Text>
    </View>
  );
}

/** The fare breakdown: lines, VAT on its own line, total. */
export function FareBreakdown({ fare }: { fare: { lines: FareLine[]; netPence: number; vatPence: number; totalPence: number; vatRatePercent: number } }) {
  return (
    <View>
      {fare.lines.map((l, i) => (
        <View key={i} style={styles.row}>
          <Text style={[styles.key, { flex: 1, paddingRight: 8 }]}>{l.label}</Text>
          <Text style={styles.val}>{gbp(l.amountPence)}</Text>
        </View>
      ))}
      <View style={[styles.row, styles.rowTop]}>
        <Text style={styles.key}>Subtotal before VAT</Text>
        <Text style={styles.val}>{gbp(fare.netPence)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.key}>VAT at {fare.vatRatePercent}%</Text>
        <Text style={styles.val}>{gbp(fare.vatPence)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.total}>Total to pay</Text>
        <Text style={styles.total}>{gbp(fare.totalPence)}</Text>
      </View>
    </View>
  );
}

/**
 * Works out the fare from the server once the journey is known and shows it, with VAT on its own line.
 * The same figures are worked out again on the server when the booking is made.
 */
export function FareCard({ request, showNotice, hourly, onFare }: {
  /** The body sent to the quote service, or null when the journey is not complete yet. */
  request: Record<string, any> | null;
  showNotice?: boolean;
  hourly?: boolean;
  onFare?: (fare: FareResult | null) => void;
}) {
  const [fare, setFare] = useState<FareResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = request ? JSON.stringify(request) : '';

  useEffect(() => {
    setError('');
    if (!request) { setFare(null); onFare?.(null); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const res: FareResult = await api.quoteFare(request);
        if (cancelled) return;
        setFare(res);
        onFare?.(res.available ? res : null);
      } catch (e: any) {
        if (cancelled) return;
        setFare(null);
        onFare?.(null);
        // A missing map key (503) is not worth showing; a bad address is.
        setError(e?.statusCode === 503 ? '' : String(e?.message || '').slice(0, 160));
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 500);
    return () => { cancelled = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (busy && !fare) {
    return (
      <View style={[styles.card, { flexDirection: 'row', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.gold} size="small" />
        <Text style={[styles.key, { marginLeft: 10 }]}>Working out distance and fare…</Text>
      </View>
    );
  }
  if (error) return <Text style={styles.error}>{error}</Text>;
  if (!fare) return null;
  if (!fare.available || fare.totalPence === undefined || !fare.lines) {
    return (
      <View style={styles.card}>
        {fare.miles !== undefined && <Text style={styles.key}>Driving distance {fare.miles} miles</Text>}
        <Text style={styles.key}>We will price this journey for you in your quotation.</Text>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.heading}>YOUR FARE</Text>
      {fare.miles !== undefined && (
        <Text style={[styles.key, { marginBottom: 6 }]}>
          {fare.returnJourney ? 'Total driving distance, both ways: ' : 'Driving distance: '}
          <Text style={styles.strong}>{fare.miles} miles</Text>{fare.minutes ? ` · about ${fare.minutes} min` : ''}
        </Text>
      )}
      {fare.includedMiles ? <Text style={[styles.key, { marginBottom: 6 }]}>Includes <Text style={styles.strong}>{fare.includedMiles} miles</Text></Text> : null}
      <FareBreakdown fare={{ lines: fare.lines, netPence: fare.netPence || 0, vatPence: fare.vatPence || 0, totalPence: fare.totalPence, vatRatePercent: fare.vatRatePercent || 0 }} />
      {(fare.laterServices || []).length > 0 && <ServicesSummary services={fare.laterServices || []} fareTotalPence={fare.totalPence} grandTotalPence={fare.grandTotalPence} />}
      {showNotice && <LaterChargesNotice later={fare.laterCharges} hourly={hourly} services={fare.laterServices} vatRatePercent={fare.vatRatePercent} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(215, 182, 93, 0.07)',
    borderRadius: layout.cardBorderRadius,
    borderWidth: 1,
    borderColor: colors.goldBorder,
    padding: spacing.md,
    marginVertical: spacing.sm
  },
  heading: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, marginBottom: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  rowTop: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', marginTop: 4, paddingTop: 6 },
  key: { color: colors.textSecondary, fontSize: typography.fontSize.xs },
  val: { color: colors.white, fontSize: typography.fontSize.xs, fontWeight: '600' },
  strong: { color: colors.white, fontWeight: '700' },
  total: { color: colors.gold, fontSize: typography.fontSize.body, fontWeight: '700', marginTop: 2 },
  error: { color: '#F87171', fontSize: typography.fontSize.xs, marginVertical: spacing.xs },
  notice: { borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)', marginTop: spacing.sm, paddingTop: spacing.sm },
  noticeTitle: { color: colors.white, fontSize: 10, fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  noticeLine: { color: colors.textSecondary, fontSize: typography.fontSize.xs, lineHeight: 18, marginBottom: 2 },
  noticeFoot: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 6 }
});
