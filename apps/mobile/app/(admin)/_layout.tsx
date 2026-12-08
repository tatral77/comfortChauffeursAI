import React, { useEffect } from 'react';
import { ColorValue, Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, typography } from '../../src/theme/tokens';
import { useChatUnread } from '../../src/chat/ChatContext';
import { chatTabOptions } from '../../src/chat/chatTab';
import { canAccess } from '../../src/admin/adminApi';
import { hiddenTab } from '../../src/navigation/hiddenTab';

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;

// Screens reached from the Overview and More tabs rather than from the tab bar.
const HIDDEN = ['booking/[id]', 'enquiries', 'customers', 'partners', 'finance', 'refunds', 'marketplace', 'supplier-accounts', 'new-booking', 'reviews', 'audit', 'reports', 'quotes', 'payments'] as const;

export default function AdminTabsLayout() {
  const { isAuthenticated, availableWorkspaces, isLoading, user } = useAuth();
  const router = useRouter();
  const roles = user?.roles;
  const { total: chatUnread } = useChatUnread();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/(auth)/login');
    } else if (!availableWorkspaces.includes('admin')) {
      router.replace('/(auth)/role-select');
    }
  }, [isAuthenticated, availableWorkspaces, isLoading, router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarStyle: {
          backgroundColor: colors.charcoalCard,
          borderTopColor: colors.charcoalBorder,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6
        },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: { fontFamily: typography.fontFamily.sans, fontSize: 11, fontWeight: '600' }
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Overview', tabBarIcon: icon('📊') }} />
      <Tabs.Screen name="bookings" options={{ title: 'Bookings', tabBarIcon: icon('📅'), ...(canAccess(roles, 'bookings') ? {} : hiddenTab) }} />
      <Tabs.Screen name="dispatch" options={{ title: 'Dispatch', tabBarIcon: icon('⚡'), ...(canAccess(roles, 'dispatch') ? {} : hiddenTab) }} />
      <Tabs.Screen name="chats" options={chatTabOptions(chatUnread)} />
      <Tabs.Screen name="fleet" options={{ title: 'Fleet', tabBarIcon: icon('🚘'), ...(canAccess(roles, 'fleet') ? {} : hiddenTab) }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('⋯') }} />
      {HIDDEN.map((name) => (
        <Tabs.Screen key={name} name={name} options={hiddenTab} />
      ))}
    </Tabs>
  );
}
