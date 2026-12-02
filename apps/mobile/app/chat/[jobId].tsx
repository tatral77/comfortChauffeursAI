import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { api } from '../../src/api/client';
import { useChatUnread } from '../../src/chat/ChatContext';

interface Conversation {
  yourRole: 'customer' | 'chauffeur' | 'staff';
  bookingReference?: string;
  participants: { customer: string | null; chauffeur: string | null; dispatch: string };
  canSend: boolean;
  closedReason: string | null;
  dispatchPhone: string;
  dispatchPhoneTel: string;
  messages: Array<{ id: string; from: 'customer' | 'chauffeur' | 'dispatch'; name: string; mine: boolean; text: string; at: string }>;
}

const CHAUFFEUR_QUICK_REPLIES = ["I'm on my way", "I'm outside", 'Running 5 minutes late', 'I have arrived at the pickup point'];

const stamp = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * One journey's conversation between the customer, the assigned chauffeur and dispatch, on a screen of its own (no tab bar, so the
 * message box sits just above the keyboard). Opening it marks the messages read, which clears the Chats badge and the alert.
 */
export default function ChatThreadScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const router = useRouter();
  const { refresh } = useChatUnread();
  const [c, setC] = useState<Conversation | null>(null);
  const [error, setError] = useState('');
  const [fatal, setFatal] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const scroller = useRef<ScrollViewInstance>(null);
  const lastCount = useRef(0);

  // "booking_<id>" is the office conversation about a booking; anything else is a journey chat with the chauffeur.
  const isOffice = typeof jobId === 'string' && jobId.startsWith('booking_');
  const base = isOffice ? `/conversations/bookings/${jobId.slice('booking_'.length)}` : `/conversations/jobs/${jobId}`;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/' as any));

  const load = useCallback(async () => {
    if (!jobId) return;
    try {
      const r = await api.request<Conversation>(base);
      setC(r);
      setFatal('');
      if (r.messages.length !== lastCount.current) {
        lastCount.current = r.messages.length;
        api.request(`${base}/read`, { method: 'POST' }).then(() => refresh()).catch(() => undefined);
        setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 120);
      }
    } catch (e: any) {
      setFatal(/confirmed/i.test(String(e?.message)) ? 'Chat opens once your chauffeur has confirmed the journey.' : /assigned/i.test(String(e?.message)) ? 'Chat opens once a chauffeur has been assigned to this journey.' : 'This chat is not available.');
    }
  }, [jobId, base, refresh]);

  useEffect(() => {
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.request(base, { method: 'POST', body: JSON.stringify({ message: body }) });
      setText('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'Could not send. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const heading = !c
    ? 'Chat'
    : c.yourRole === 'customer'
      ? (isOffice ? 'Comfort Chauffeurs' : c.participants.chauffeur || 'Your chauffeur')
      : c.yourRole === 'chauffeur'
        ? c.participants.customer || 'Customer'
        : c.bookingReference || 'Journey chat';
  const sub = !c ? '' : c.yourRole === 'customer' ? (isOffice ? 'You and the Comfort Chauffeurs team' : 'You, your chauffeur and dispatch') : c.yourRole === 'chauffeur' ? 'You, the customer and dispatch' : `${c.participants.customer || 'Customer'}, ${c.participants.chauffeur || 'chauffeur'} and dispatch`;

  return (
    <SafeAreaView style={styles.safe}>
      <BrandHeader title={heading} subtitle={sub} onBack={goBack} />
      {fatal ? (
        <View style={styles.center}><Text style={styles.fatal}>{fatal}</Text><TouchableOpacity onPress={goBack} style={styles.backBtn}><Text style={styles.backText}>BACK</Text></TouchableOpacity></View>
      ) : !c ? (
        <ActivityIndicator color={colors.gold} style={{ marginTop: spacing.xxxl }} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView ref={scroller} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}>
            {c.messages.length === 0 && <Text style={styles.empty}>No messages yet. Say hello.</Text>}
            {c.messages.map((m) => (
              <View key={m.id} style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
                <Text style={styles.who}>{m.mine ? 'You' : m.from === 'dispatch' ? 'Comfort Chauffeurs' : m.name} • {stamp(m.at)}</Text>
                <Text style={styles.msg}>{m.text}</Text>
              </View>
            ))}
          </ScrollView>

          {c.canSend ? (
            <View style={styles.composer}>
              {!!error && <Text style={styles.error}>{error}</Text>}
              {c.yourRole === 'chauffeur' && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.quickRow}>
                  {CHAUFFEUR_QUICK_REPLIES.map((q) => (
                    <TouchableOpacity key={q} onPress={() => setText(q)} style={styles.quick} accessibilityRole="button" accessibilityLabel={`Use quick reply: ${q}`}>
                      <Text style={styles.quickText}>{q}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
              <View style={styles.composeRow}>
                <TextInput
                  style={styles.input}
                  value={text}
                  onChangeText={setText}
                  placeholder="Write a message"
                  placeholderTextColor={colors.textSecondary}
                  multiline
                  maxLength={1000}
                  onFocus={() => setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 250)}
                />
                <TouchableOpacity onPress={send} disabled={busy || !text.trim()} style={[styles.send, (busy || !text.trim()) && { opacity: 0.45 }]} accessibilityRole="button" accessibilityLabel="Send message">
                  <Text style={styles.sendText}>{busy ? '...' : 'SEND'}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity onPress={() => Linking.openURL(c.dispatchPhoneTel).catch(() => undefined)} accessibilityRole="button" accessibilityLabel="Call dispatch">
                <Text style={styles.call}>Need us urgently? Call dispatch {c.dispatchPhone}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.composer}><Text style={styles.empty}>{c.closedReason || 'This conversation is closed.'}</Text></View>
          )}
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
  fatal: { color: colors.textSecondary, textAlign: 'center', fontSize: 15, lineHeight: 22 },
  backBtn: { borderWidth: 1, borderColor: colors.gold, borderRadius: 6, paddingHorizontal: spacing.xl, paddingVertical: 10 },
  backText: { color: colors.gold, fontWeight: '800', letterSpacing: 1 },
  thread: { padding: spacing.lg, gap: spacing.sm, flexGrow: 1 },
  empty: { color: colors.textSecondary, textAlign: 'center', fontSize: 13 },
  bubble: { borderRadius: 12, padding: spacing.sm + 2, maxWidth: '86%' },
  mine: { alignSelf: 'flex-end', backgroundColor: 'rgba(215,182,93,0.2)' },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.charcoalSurface },
  who: { color: colors.textSecondary, fontSize: 10, marginBottom: 2 },
  msg: { color: colors.white, fontSize: typography.fontSize.body },
  composer: { borderTopWidth: 1, borderTopColor: colors.charcoalBorder, backgroundColor: colors.charcoalCard, padding: spacing.md, paddingBottom: Platform.OS === 'ios' ? spacing.md : spacing.md, gap: spacing.xs },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { flex: 1, maxHeight: 120, minHeight: 44, backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, color: colors.white, paddingHorizontal: spacing.md, paddingVertical: 10 },
  send: { backgroundColor: colors.gold, borderRadius: layout.cardBorderRadius, paddingHorizontal: spacing.lg, height: 44, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: colors.charcoal, fontWeight: '800', letterSpacing: 1, fontSize: 12 },
  call: { color: colors.gold, fontSize: 12, fontWeight: '700', textAlign: 'center', paddingTop: 4 },
  error: { color: '#F87171', fontSize: 12 },
  quickRow: { gap: spacing.sm, paddingBottom: spacing.xs },
  quick: { borderWidth: 1, borderColor: colors.gold, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  quickText: { color: colors.gold, fontSize: 12, fontWeight: '700' }
});
