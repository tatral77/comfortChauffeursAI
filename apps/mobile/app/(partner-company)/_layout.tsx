import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, typography } from '../../src/theme/tokens';
import { useChatUnread } from '../../src/chat/ChatContext';
import { chatTabOptions } from '../../src/chat/chatTab';
import { hiddenTab } from '../../src/navigation/hiddenTab';

/** Workspace for the people who run an external company: opportunities, driver and vehicle nomination, statements. */
export default function PartnerCompanyTabsLayout() {
  const { isAuthenticated, availableWorkspaces, isLoading } = useAuth();
  const router = useRouter();
  const { total: chatUnread } = useChatUnread();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/(auth)/login');
    } else if (!availableWorkspaces.includes('partner_company')) {
      router.replace('/(auth)/role-select');
    }
  }, [isAuthenticated, availableWorkspaces, isLoading, router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarStyle: { backgroundColor: colors.charcoalCard, borderTopColor: colors.charcoalBorder, borderTopWidth: 1, height: 60, paddingBottom: 8, paddingTop: 6 },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontFamily: typography.fontFamily.sans, fontSize: 11, fontWeight: '600' }
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Available', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>✦</Text> }} />
      <Tabs.Screen name="jobs" options={{ title: 'Jobs', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>📋</Text> }} />
      <Tabs.Screen name="chats" options={chatTabOptions(chatUnread)} />
      <Tabs.Screen name="earnings" options={{ title: 'Account', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>£</Text> }} />
      <Tabs.Screen name="company" options={{ title: 'Company', tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>🏢</Text> }} />
      {['company-chauffeurs', 'company-fleet', 'company-invoices', 'company-settlements', 'company-documents', 'company-details', 'company-bank'].map((name) => (
        <Tabs.Screen key={name} name={name} options={hiddenTab} />
      ))}
    </Tabs>
  );
}
