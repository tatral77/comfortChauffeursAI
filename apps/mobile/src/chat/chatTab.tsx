import React from 'react';
import { ColorValue, Text } from 'react-native';

/** Options for the Chats tab in every workspace: the speech-bubble icon and its own unread badge (separate from the bell). */
export const chatTabOptions = (unread: number) => ({
  title: 'Chats',
  tabBarIcon: ({ color }: { color: ColorValue }) => <Text style={{ color, fontSize: 18 }}>💬</Text>,
  tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
  tabBarBadgeStyle: { backgroundColor: '#F87171', color: '#FFFFFF', fontSize: 10, fontWeight: '800' as const }
});
