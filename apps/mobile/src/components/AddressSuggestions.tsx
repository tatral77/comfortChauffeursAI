import React, { useEffect, useRef, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { colors, spacing } from '../theme/tokens';

interface Suggestion { placeId: string; description: string }

const newSession = () => `s${Date.now()}${Math.random().toString(36).slice(2, 10)}`;

/**
 * Google Places suggestions (through our own server, so the key stays private) for the address box just above it.
 * Place it directly under any text input and pass that input's text; tapping a suggestion fills the full address.
 * If suggestions are unavailable the box simply stays a plain text input.
 */
export function AddressSuggestions({ value, onPick }: { value: string; onPick: (address: string, placeId: string) => void }) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const session = useRef(newSession());
  const picked = useRef<string | null>(null);

  useEffect(() => {
    const q = (value || '').trim();
    if (picked.current === value) return; // the text came from choosing a suggestion: do not search again
    if (q.length < 3) { setItems([]); return; }
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const r = await api.placesAutocomplete(q, session.current);
        if (!cancelled) setItems(r?.suggestions || []);
      } catch {
        if (!cancelled) setItems([]);
      }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [value]);

  if (items.length === 0) return null;
  return (
    <View style={{ borderWidth: 1, borderColor: colors.gold, borderRadius: 8, backgroundColor: colors.charcoalCard, marginTop: -spacing.xs, marginBottom: spacing.md, overflow: 'hidden' }} accessibilityLabel="Address suggestions">
      {items.map((s, i) => (
        <TouchableOpacity
          key={s.placeId}
          accessibilityRole="button"
          onPress={() => { picked.current = s.description; setItems([]); session.current = newSession(); onPick(s.description, s.placeId); }}
          style={{ paddingVertical: 12, paddingHorizontal: spacing.md, borderBottomWidth: i === items.length - 1 ? 0 : 1, borderBottomColor: colors.charcoalBorder, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
        >
          <Text style={{ color: colors.gold }}>📍</Text>
          <Text style={{ color: colors.white, fontSize: 14, flex: 1 }}>{s.description}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
