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
import { ColorValue, View } from 'react-native';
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

// Colourful pill selected state (2026-12-16, Hasnat): no square yellow
// box — the focused icon sits in a rounded pill in its own colour
// (forest/amber brand + Google-inspired supporting colours), label in
// the same colour, readable in light and dark.
interface TabColour { pill: string; icon: string; label: string; labelDark: string }
const TAB_GREEN: TabColour = { pill: '#1f4d36', icon: '#ffffff', label: '#1f4d36', labelDark: '#7ddba8' };
const TAB_BLUE: TabColour = { pill: '#1a73e8', icon: '#ffffff', label: '#1557b0', labelDark: '#8ab4f8' };
const TAB_AMBER: TabColour = { pill: '#e2a93b', icon: '#173a28', label: '#8a5a00', labelDark: '#f2b63d' };
const TAB_RED: TabColour = { pill: '#d93025', icon: '#ffffff', label: '#b3261e', labelDark: '#f28b82' };
const TAB_PURPLE: TabColour = { pill: '#7b1fa2', icon: '#ffffff', label: '#6a1b9a', labelDark: '#ce93d8' };

function makeIcon(iconName: string, iconNameOutline: string, colour: TabColour) {
  return function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <AnimatedTabIcon focused={focused}>
        <View
          style={{
            // Explicit box: padding-only pill collapsed the icon glyph to
            // a dot on device (v1.4.11 screenshots) — fixed width/height,
            // centred, curved pill, 3D shadow/depth edge when selected.
            width: 56,
            height: 32,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: focused ? colour.pill : 'transparent',
            borderBottomWidth: focused ? 3 : 0,
            borderBottomColor: 'rgba(0,0,0,0.35)',
            shadowColor: colour.pill,
            shadowOffset: { width: 0, height: focused ? 3 : 0 },
            shadowOpacity: focused ? 0.45 : 0,
            shadowRadius: 5,
            elevation: focused ? 5 : 0,
          }}
        >
          <Ionicons
            name={focused ? (iconName as any) : (iconNameOutline as any)}
            size={25}
            color={focused ? colour.icon : colour.label}
            style={{ width: 25, height: 25, lineHeight: 25, textAlign: 'center' }}
          />
        </View>
      </AnimatedTabIcon>
    );
  };
}

export default function RiderTabsLayout() {
  const { colors: c, dark } = useTheme();
  const { t } = useLanguage();
  const { tabBarHeight, tabBarPaddingBottom } = useTabBarMetrics();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        // Safe-area aware (see customer layout): no Android nav overlap,
        // screen bottom buttons clear of the bar.
        sceneStyle: { paddingBottom: TAB_SCENE_BOTTOM_PADDING },
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.secondary,
          borderTopWidth: 1,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          height: tabBarHeight,
          paddingTop: 6,
          paddingBottom: tabBarPaddingBottom,
          elevation: 8,
          shadowColor: c.primaryDeep,
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: c.primaryDeep,
        tabBarItemStyle: { borderRadius: 999, marginHorizontal: 0, marginVertical: 4, paddingHorizontal: 0 },
        tabBarInactiveTintColor: c.textMuted,
        // Labels (EN + longer Urdu) must never clip: smaller fixed
        // size, no font-scaling blow-up, full item width.
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontFamily: 'BricolageGrotesque_600SemiBold',
          fontSize: 10,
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
          tabBarIcon: makeIcon('home', 'home-outline', TAB_GREEN),
          tabBarActiveTintColor: dark ? TAB_GREEN.labelDark : TAB_GREEN.label,
        }}
      />
      <Tabs.Screen
        name="current"
        options={{
          title: t(STR.current),
          tabBarIcon: makeIcon('bicycle', 'bicycle-outline', TAB_RED),
          tabBarActiveTintColor: dark ? TAB_RED.labelDark : TAB_RED.label,
        }}
      />
      <Tabs.Screen
        name="chats"
        options={{
          title: t(STR.chat),
          tabBarIcon: makeIcon('chatbubbles', 'chatbubbles-outline', TAB_BLUE),
          tabBarActiveTintColor: dark ? TAB_BLUE.labelDark : TAB_BLUE.label,
        }}
      />
      <Tabs.Screen
        name="performance"
        options={{
          title: t(STR.performance),
          tabBarIcon: makeIcon('stats-chart', 'stats-chart-outline', TAB_AMBER),
          tabBarActiveTintColor: dark ? TAB_AMBER.labelDark : TAB_AMBER.label,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t(STR_COMMON.profile),
          tabBarIcon: makeIcon('person', 'person-outline', TAB_PURPLE),
          tabBarActiveTintColor: dark ? TAB_PURPLE.labelDark : TAB_PURPLE.label,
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
