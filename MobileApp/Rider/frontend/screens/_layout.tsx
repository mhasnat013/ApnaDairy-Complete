// app/(rider)/_layout.tsx
// Bottom tab navigator for the rider app: Dashboard, Current, Chat,
// Performance, Profile. Follows app/(tabs)/_layout.tsx exactly (theme
// tokens, bilingual titles, Ionicons filled/outline). Navigation (the
// active-ride detail screen) and the per-ride chat thread are hidden
// routes — reachable from Current / Chat, never shown in the tab bar.
// IMPORTANT (web): every route file in this folder becomes a tab unless
// declared here with href: null.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedTabIcon } from '@shared/components/common/Animated';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { useTabBarMetrics, TAB_SCENE_BOTTOM_PADDING } from '@shared/utils/tabBar';

const STR = {
  dashboard: { en: 'Dashboard', ur: 'ڈیش بورڈ' },
  current: { en: 'Current', ur: 'موجودہ' },
  chat: { en: 'Chat', ur: 'چیٹ' },
  performance: { en: 'Performance', ur: 'کارکردگی' },
};

function makeIcon(iconName: string, iconNameOutline: string) {
  return function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <AnimatedTabIcon focused={focused}>
      <Ionicons
        name={focused ? (iconName as any) : (iconNameOutline as any)}
        size={25}
        color={color}
      />
      </AnimatedTabIcon>
    );
  };
}

export default function RiderTabsLayout() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { tabBarHeight, tabBarPaddingBottom } = useTabBarMetrics();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        // Safe-area aware (see customer layout): no Android nav overlap,
        // screen bottom buttons clear of the bar.
        sceneStyle: { paddingBottom: TAB_SCENE_BOTTOM_PADDING },
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.secondary,
          borderTopWidth: 2,
          height: tabBarHeight,
          paddingTop: 6,
          paddingBottom: tabBarPaddingBottom,
          elevation: 8,
          shadowColor: c.primaryDeep,
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: c.primaryDeep,
        tabBarActiveBackgroundColor: c.accent,
        tabBarItemStyle: { borderRadius: 16, marginHorizontal: 2, marginVertical: 4, paddingHorizontal: 0 },
        tabBarInactiveTintColor: c.textMuted,
        // Labels (EN + longer Urdu) must never clip: smaller fixed
        // size, no font-scaling blow-up, full item width.
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontFamily: 'BricolageGrotesque_600SemiBold',
          fontSize: 11,
          lineHeight: 14,
          paddingHorizontal: 0,
          marginHorizontal: 0,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t(STR.dashboard),
          tabBarIcon: makeIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="current"
        options={{
          title: t(STR.current),
          tabBarIcon: makeIcon('bicycle', 'bicycle-outline'),
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: t(STR.chat),
          tabBarIcon: makeIcon('chatbubbles', 'chatbubbles-outline'),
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
        name="profile"
        options={{
          title: t(STR_COMMON.profile),
          tabBarIcon: makeIcon('person', 'person-outline'),
        }}
      />
      {/* Hidden routes: reachable via navigation, never shown in the tab bar. */}
      <Tabs.Screen name="navigation" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="safety" options={{ href: null }} />
      <Tabs.Screen name="support" options={{ href: null }} />
      <Tabs.Screen name="onboarding" options={{ href: null }} />
      <Tabs.Screen name="onboarding/splash" options={{ href: null }} />
      <Tabs.Screen name="onboarding/profile" options={{ href: null }} />
      <Tabs.Screen name="onboarding/documents" options={{ href: null }} />
      <Tabs.Screen name="profile/documents" options={{ href: null }} />
      <Tabs.Screen name="profile/verification" options={{ href: null }} />
    </Tabs>
  );
}
