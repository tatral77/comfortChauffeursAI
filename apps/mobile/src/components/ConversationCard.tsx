import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Linking } from 'react-native';
import { colors, layout, spacing, typography } from '../theme/tokens';
import { api } from '../api/client';

interface Conversation {
  yourRole: 'customer' | 'chauffeur' | 'staff';
  participants: { customer: string | null; chauffeur: string | null; dispatch: string };
  canSend: boolean;
  closedReason: string | null;
  unreadCount: number;
  dispatchPhone: string;
  dispatchPhoneTel: string;
  messages: Array<{ id: string; from: 'customer' | 'chauffeur' | 'dispatch'; name: string; mine: boolean; text: string; at: string }>;
}

const hm = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * The conversation about one journey between the customer, the assigned chauffeur and dispatch. It appears only once a chauffeur
 * is assigned. Phone numbers are not shown to the other side; customers can always call dispatch.
 */
export function ConversationCard({ jobId, title = 'MESSAGES', onInputFocus }: { jobId: string; title?: string; onInputFocus?: () => void }) {
  const [c, setC] = useState<Conversation | null>(null);
  const [hidden, setHidden] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const marked = useRef(0);

  const load = useCallback(async () => {
    try {
      const r = await api.request<Conversation>(`/conversations/jobs/${jobId}`);
      setC(r);
      setHidden(false);
      if (r.unreadCount > 0 && marked.current !== r.messages.length) {
        marked.current = r.messages.length;
        api.request(`/conversations/jobs/${jobId}/read`, { method: 'POST' }).catch(() => undefined);
      }
    } catch (e: any) {
      // Not assigned yet, or not yours: show nothing rather than an error.
      if (/assigned|not found/i.test(String(e?.message || ''))) setHidden(true);
    }
  }, [jobId]);

  useEffect(() => {
    load();
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.request(`/conversations/jobs/${jobId}`, { method: 'POST', body: JSON.stringify({ message: body }) });
      setText('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Could not send. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  if (hidden || !c) return null;
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {c.unreadCount > 0 && <View style={styles.dot}><Text style={styles.dotText}>{c.unreadCount}</Text></View>}
      </View>
      <Text style={styles.sub}>
        {c.yourRole === 'customer' ? `You, ${c.participants.chauffeur || 'your chauffeur'} and dispatch` : c.yourRole === 'chauffeur' ? `You, ${c.participants.customer || 'the customer'} and dispatch` : `${c.participants.customer || 'Customer'}, ${c.participants.chauffeur || 'chauffeur'} and dispatch`}
      </Text>
      {c.messages.length === 0 && <Text style={styles.empty}>No messages yet.</Text>}
      {c.messages.slice(-30).map((m) => (
        <View key={m.id} style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
          <Text style={styles.who}>{m.mine ? 'You' : m.from === 'dispatch' ? 'Comfort Chauffeurs' : m.name} • {hm(m.at)}</Text>
          <Text style={styles.msg}>{m.text}</Text>
        </View>
      ))}
      {c.canSend ? (
        <>
          <TextInput style={styles.input} value={text} onChangeText={setText} onFocus={onInputFocus} placeholder="Write a message" placeholderTextColor={colors.textSecondary} multiline maxLength={1000} />
          <View style={styles.row}>
            <TouchableOpacity onPress={send} disabled={busy || !text.trim()} style={[styles.send, (busy || !text.trim()) && { opacity: 0.5 }]} accessibilityRole="button">
              <Text style={styles.sendText}>{busy ? 'SENDING...' : 'SEND'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => Linking.openURL(c.dispatchPhoneTel).catch(() => undefined)} accessibilityRole="button" accessibilityLabel="Call dispatch">
              <Text style={styles.call}>Call dispatch {c.dispatchPhone}</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <Text style={styles.empty}>{c.closedReason || 'This conversation is closed.'}</Text>
      )}
      {!!error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md, marginTop: spacing.md, gap: spacing.xs },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { color: colors.gold, fontSize: 11, fontWeight: '700', letterSpacing: 1.5 },
  dot: { backgroundColor: '#F87171', borderRadius: 10, minWidth: 20, paddingHorizontal: 6, alignItems: 'center' },
  dotText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: 12 },
  empty: { color: colors.textSecondary, fontSize: 13 },
  bubble: { borderRadius: 10, padding: spacing.sm, maxWidth: '92%' },
  mine: { alignSelf: 'flex-end', backgroundColor: 'rgba(215,182,93,0.15)' },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.charcoalSurface },
  who: { color: colors.textSecondary, fontSize: 10, marginBottom: 2 },
  msg: { color: colors.white, fontSize: typography.fontSize.sm },
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, padding: spacing.sm, minHeight: 44, marginTop: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  send: { backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: spacing.md, paddingVertical: 10 },
  sendText: { color: colors.charcoal, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
  call: { color: colors.gold, fontSize: 12, fontWeight: '700' },
  error: { color: '#F87171', fontSize: 12 }
});
