import React, { useEffect } from 'react';
import { Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, typography } from '../../src/theme/tokens';
import { useChatUnread } from '../../src/chat/ChatContext';
import { chatTabOptions } from '../../src/chat/chatTab';

export default function ChauffeurTabsLayout() {
  const { isAuthenticated, availableWorkspaces, isLoading } = useAuth();
  const router = useRouter();
  const { total: chatUnread } = useChatUnread();

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/(auth)/login');
    } else if (!availableWorkspaces.includes('company_chauffeur')) {
      router.replace('/(auth)/role-select');
    }
  }, [isAuthenticated, availableWorkspaces, isLoading, router]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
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
          title: 'Today',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>⏱</Text>
        }}
      />
      <Tabs.Screen
        name="jobs"
        options={{
          title: 'Jobs',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>📋</Text>
        }}
      />
      <Tabs.Screen name="chats" options={chatTabOptions(chatUnread)} />
      <Tabs.Screen name="inbox" options={{ href: null }} />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Account',
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 18 }}>👤</Text>
        }}
      />

      {/* Subroutes hidden from tab bar */}
      <Tabs.Screen
        name="job/[id]"
        options={{
          href: null,
          title: 'Job Details'
        }}
      />
      <Tabs.Screen
        name="reviews"
        options={{
          href: null,
          title: 'My ratings'
        }}
      />
      <Tabs.Screen
        name="vehicle-check"
        options={{
          href: null,
          title: 'Pre-Service Vehicle Check'
        }}
      />
      <Tabs.Screen
        name="defects"
        options={{
          href: null,
          title: 'Report Vehicle Defect'
        }}
      />
      <Tabs.Screen
        name="expenses"
        options={{
          href: null,
          title: 'Expense Logging'
        }}
      />
      <Tabs.Screen
        name="availability"
        options={{
          href: null,
          title: 'Availability & Leave'
        }}
      />
    </Tabs>
  );
}
