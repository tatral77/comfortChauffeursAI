import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { api } from '../api/client';

/** An airport point the customer chose: where they are met (arrivals) or dropped (departures). */
export interface AirportPick {
  pointId: string;
  airportCode: string;
  airportName: string;
  terminalName: string;
  pointName: string;
  address: string;
  placeId?: string | null;
}

interface Option extends AirportPick { search: string }

let cache: any[] | null = null;
const labelOf = (o: AirportPick) => `${o.airportCode} · ${o.airportName}${o.terminalName && o.terminalName !== 'Main terminal' ? ` · ${o.terminalName}` : ''}`;

/**
 * A searchable list of every UK airport and terminal, opened from a field. Type a code (LHR), a name (Heathrow), a city or a
 * terminal. For a pickup it lists where passengers are met (arrivals); for a drop-off, where they are dropped (departures).
 */
export function AirportPicker({ kind, value, onChange, label }: {
  kind: 'arrival_pickup' | 'departure_dropoff';
  value: AirportPick | null;
  onChange: (pick: AirportPick) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [airports, setAirports] = useState<any[]>(cache || []);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || cache) return;
    setLoading(true);
    setError('');
    api.getAirports()
      .then((a) => { cache = a; setAirports(a); })
      .catch(() => setError('The airport list could not be loaded. Check your connection and try again.'))
      .finally(() => setLoading(false));
  }, [open]);

  const options: Option[] = useMemo(() => {
    const out: Option[] = [];
    for (const a of airports) {
      for (const t of a.terminals || []) {
        for (const p of t.points || []) {
          if (p.kind !== kind) continue;
          out.push({
            pointId: p.id, airportCode: a.code, airportName: a.name, terminalName: t.name, pointName: p.name, address: p.address, placeId: p.placeId,
            search: `${a.code} ${a.name} ${a.city || ''} ${a.region} ${t.name} ${t.name.replace(/terminal\s*/i, 'T')} ${p.name}`.toLowerCase()
          });
        }
      }
    }
    return out;
  }, [airports, kind]);

  const shown = useMemo(() => {
    const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return options;
    const hits = options.filter((o) => words.every((w) => o.search.includes(w)));
    return hits.sort((a, b) => Number(b.airportCode.toLowerCase() === words[0]) - Number(a.airportCode.toLowerCase() === words[0]));
  }, [options, text]);

  const choose = (o: Option) => {
    const { search: _s, ...pick } = o;
    void _s;
    onChange(pick);
    setOpen(false);
    setText('');
  };

  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TouchableOpacity style={styles.field} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`${label}. ${value ? labelOf(value) : 'Not chosen'}. Tap to search.`}>
        <Text style={value ? styles.fieldText : styles.placeholder} numberOfLines={2}>{value ? labelOf(value) : 'Search airport, code or terminal'}</Text>
        <Text style={styles.chevron}>⌕</Text>
      </TouchableOpacity>
      {value ? <Text style={styles.sub}>{value.pointName}, {value.address}</Text> : null}

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.modal}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{kind === 'arrival_pickup' ? 'Arrival airport and terminal' : 'Departure airport and terminal'}</Text>
            <TouchableOpacity onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close"><Text style={styles.close}>✕</Text></TouchableOpacity>
          </View>
          <TextInput
            style={styles.search}
            placeholder="Type an airport, code (LHR) or terminal"
            placeholderTextColor={colors.textSecondary}
            value={text}
            onChangeText={setText}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
          />
          {loading ? <ActivityIndicator color={colors.gold} style={{ marginTop: spacing.lg }} /> : null}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <FlatList
            data={shown}
            keyExtractor={(o) => o.pointId}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={<Text style={styles.empty}>{loading || error ? '' : 'No airport matches. Try the airport name or its three-letter code.'}</Text>}
            renderItem={({ item }) => (
              <TouchableOpacity style={styles.row} onPress={() => choose(item)} accessibilityRole="button">
                <Text style={styles.rowTitle}><Text style={styles.code}>{item.airportCode}</Text> · {item.airportName}</Text>
                <Text style={styles.rowSub}>{item.terminalName !== 'Main terminal' ? `${item.terminalName} · ` : ''}{item.pointName}</Text>
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, marginTop: spacing.sm, marginBottom: 6 },
  field: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.charcoalSurface, borderRadius: layout.cardBorderRadius,
    borderWidth: 1, borderColor: colors.charcoalBorder, paddingHorizontal: spacing.md, paddingVertical: 14, minHeight: 48
  },
  fieldText: { color: colors.white, fontSize: typography.fontSize.sm, flex: 1, paddingRight: 8 },
  placeholder: { color: colors.textSecondary, fontSize: typography.fontSize.sm, flex: 1, paddingRight: 8 },
  chevron: { color: colors.gold, fontSize: 18 },
  sub: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, marginTop: 6 },
  modal: { flex: 1, backgroundColor: colors.charcoal, padding: spacing.gutter },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  modalTitle: { color: colors.white, fontSize: typography.fontSize.subheading, fontWeight: '700', flex: 1 },
  close: { color: colors.gold, fontSize: 22, paddingHorizontal: 8 },
  search: {
    backgroundColor: colors.charcoalSurface, color: colors.white, borderRadius: layout.cardBorderRadius, borderWidth: 1, borderColor: colors.goldBorder,
    paddingHorizontal: spacing.md, paddingVertical: 12, fontSize: typography.fontSize.sm, marginBottom: spacing.sm
  },
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' },
  rowTitle: { color: colors.white, fontSize: typography.fontSize.sm },
  code: { color: colors.gold, fontWeight: '700' },
  rowSub: { color: colors.textSecondary, fontSize: typography.fontSize.xs, marginTop: 2 },
  empty: { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg },
  error: { color: '#F87171', marginTop: spacing.md, fontSize: typography.fontSize.xs }
});
