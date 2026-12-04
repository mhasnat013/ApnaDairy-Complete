// app/(rider)/_layout.tsx
// Bottom tab navigator for the rider app: Home, Performance, Navigation,
// Profile. Follows app/(tabs)/_layout.tsx exactly (theme tokens, bilingual
// titles, Ionicons filled/outline). Chat, notifications and onboarding are
// hidden routes — reachable via navigation, never shown in the tab bar.
// IMPORTANT (web): every route file in this folder becomes a tab unless
// declared here with href: null.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../src/i18n/common';

const STR = {
  performance: { en: 'Performance', ur: 'کارکردگی' },
  navigation: { en: 'Navigation', ur: 'نیویگیشن' },
};

function makeIcon(iconName: string, iconNameOutline: string) {
  return function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <Ionicons
        name={focused ? (iconName as any) : (iconNameOutline as any)}
        size={25}
        color={color}
      />
    );
  };
}

export default function RiderTabsLayout() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          elevation: 8,
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textMuted,
        tabBarLabelStyle: {
          fontFamily: 'BricolageGrotesque_600SemiBold',
          fontSize: 13,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t(STR_COMMON.home),
          tabBarIcon: makeIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="performance"
        options={{
          title: t(STR.performance),
          tabBarIcon: makeIcon('stats-chart', 'stats-chart-outline'),
        }}
      />
      <Tabs.Screen
        name="navigation"
        options={{
          title: t(STR.navigation),
          tabBarIcon: makeIcon('navigate', 'navigate-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t(STR_COMMON.profile),
          tabBarIcon: makeIcon('person', 'person-outline'),
        }}
      />
      {/* Hidden routes: reachable via navigation, never shown in the tab bar. */}
      <Tabs.Screen name="chat" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="onboarding" options={{ href: null }} />
      <Tabs.Screen name="onboarding/splash" options={{ href: null }} />
      <Tabs.Screen name="onboarding/profile" options={{ href: null }} />
      <Tabs.Screen name="onboarding/documents" options={{ href: null }} />
      <Tabs.Screen name="profile/documents" options={{ href: null }} />
      <Tabs.Screen name="profile/verification" options={{ href: null }} />
    </Tabs>
  );
}
