import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, typography } from '../../src/theme/tokens';
import { useChatUnread } from '../../src/chat/ChatContext';
import { chatTabOptions } from '../../src/chat/chatTab';
import { hiddenTab } from '../../src/navigation/hiddenTab';

export default function CustomerTabsLayout() {
  const { isAuthenticated, availableWorkspaces, isLoading } = useAuth();
  const router = useRouter();
  const { total: chatUnread } = useChatUnread();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/(auth)/login');
    } else if (!availableWorkspaces.includes('customer')) {
      router.replace('/(auth)/role-select');
    }
  }, [isAuthenticated, availableWorkspaces, isLoading, router]);

  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarStyle: {
          backgroundColor: '#090D11',
          borderTopColor: 'rgba(215, 182, 93, 0.25)',
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 10,
          paddingTop: 6
        },
        tabBarActiveTintColor: colors.gold,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontFamily: typography.fontFamily.sans,
          fontSize: 10,
          fontWeight: '700',
          letterSpacing: 0.5,
          marginTop: 2
        }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⌂</Text>
        }}
      />
      <Tabs.Screen
        name="book"
        options={{
          title: 'Book',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>✦</Text>
        }}
      />
      <Tabs.Screen
        name="trips"
        options={{
          title: 'Trips',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>✈</Text>
        }}
      />
      <Tabs.Screen name="chats" options={chatTabOptions(chatUnread)} />
      <Tabs.Screen name="inbox" options={hiddenTab} />
      <Tabs.Screen name="invoices" options={hiddenTab} />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>👤</Text>
        }}
      />

      {/* Subroutes hidden from tab bar */}
      <Tabs.Screen
        name="trip/[reference]"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen
        name="quotes/[id]"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen
        name="receipt"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen
        name="claim"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          ...hiddenTab
        }}
      />
      <Tabs.Screen name="event-new" options={hiddenTab} />
      <Tabs.Screen name="event/[reference]" options={hiddenTab} />
    </Tabs>
  );
}
