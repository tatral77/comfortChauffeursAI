import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollViewInstance
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { useAuth } from '../../src/auth/AuthContext';

interface DispatchMessage {
  id: string;
  sender: 'dispatch' | 'chauffeur';
  senderName: string;
  body: string;
  timestamp: string;
}

const INITIAL_MESSAGES: DispatchMessage[] = [
  {
    id: 'm1',
    sender: 'dispatch',
    senderName: 'Operations Desk',
    body: 'Good day. Heathrow Flight BA49 has touched down 10 minutes early. First Wing VIP pickup ready on schedule.',
    timestamp: '14:15'
  },
  {
    id: 'm2',
    sender: 'dispatch',
    senderName: 'Operations Desk',
    body: 'Daily walkaround and pre-service vehicle inspection reminder logged for vehicle CC26 LUX.',
    timestamp: '12:00'
  }
];

export default function ChauffeurInboxScreen() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<DispatchMessage[]>(INITIAL_MESSAGES);
  const [inputText, setInputText] = useState('');
  const scrollRef = useRef<ScrollViewInstance>(null);

  const handleSend = () => {
    if (!inputText.trim()) return;

    const newMsg: DispatchMessage = {
      id: `msg_${Date.now()}`,
      sender: 'chauffeur',
      senderName: user?.fullName || 'Chauffeur',
      body: inputText.trim(),
      timestamp: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages([...messages, newMsg]);
    setInputText('');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <BrandHeader
        title="Operations Dispatch"
        subtitle="Direct Hotline & Chauffeur Channel"
        showRoleBadge
      />

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          {/* Dispatch Notice Card */}
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>OPERATIONS DISPATCH DESK</Text>
            <Text style={styles.noticeSub}>
              Direct operational line for flight updates, gate variations, and delay notices. For emergencies, call the hotline directly.
            </Text>
          </View>

          {/* Messages Thread */}
          {messages.map((m) => {
            const isMe = m.sender === 'chauffeur';
            return (
              <View
                key={m.id}
                style={[styles.msgContainer, isMe ? styles.msgMeContainer : styles.msgDispatchContainer]}
              >
                <View style={[styles.msgBubble, isMe ? styles.msgBubbleMe : styles.msgBubbleDispatch]}>
                  <Text style={[styles.msgSender, isMe && { color: colors.charcoal }]}>
                    {m.senderName} • {m.timestamp}
                  </Text>
                  <Text style={[styles.msgBody, isMe && { color: colors.charcoal }]}>
                    {m.body}
                  </Text>
                </View>
              </View>
            );
          })}
        </ScrollView>

        {/* Input Bar */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 300)}
            placeholder="Message operations dispatch..."
            placeholderTextColor={colors.textSecondary}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
            <Text style={styles.sendBtnText}>SEND</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
    paddingBottom: spacing.lg
  },
  noticeCard: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: layout.cardBorderRadius,
    padding: spacing.md,
    marginBottom: spacing.md
  },
  noticeTitle: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 2
  },
  noticeSub: {
    color: colors.textSecondary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    lineHeight: 16
  },
  msgContainer: {
    marginBottom: spacing.sm,
    flexDirection: 'row'
  },
  msgMeContainer: {
    justifyContent: 'flex-end'
  },
  msgDispatchContainer: {
    justifyContent: 'flex-start'
  },
  msgBubble: {
    maxWidth: '85%',
    borderRadius: 8,
    padding: spacing.md
  },
  msgBubbleDispatch: {
    backgroundColor: colors.charcoalCard,
    borderWidth: 1,
    borderColor: colors.charcoalBorder
  },
  msgBubbleMe: {
    backgroundColor: colors.gold
  },
  msgSender: {
    color: colors.gold,
    fontFamily: typography.fontFamily.sans,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 4
  },
  msgBody: {
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 13,
    lineHeight: 18
  },
  inputContainer: {
    flexDirection: 'row',
    padding: spacing.sm,
    backgroundColor: colors.charcoalCard,
    borderTopWidth: 1,
    borderTopColor: colors.charcoalBorder,
    gap: spacing.sm,
    alignItems: 'center'
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.charcoal,
    borderWidth: 1,
    borderColor: colors.charcoalBorder,
    borderRadius: 6,
    color: colors.textPrimary,
    fontFamily: typography.fontFamily.sans,
    fontSize: 14,
    paddingHorizontal: spacing.md,
    paddingVertical: 10
  },
  sendBtn: {
    backgroundColor: colors.gold,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: 4
  },
  sendBtnText: {
    color: colors.charcoal,
    fontFamily: typography.fontFamily.sans,
    fontSize: 12,
    fontWeight: '700'
  }
});
