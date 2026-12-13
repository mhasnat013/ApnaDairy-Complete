// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// app/(tabs)/_layout.tsx
// Bottom tab navigator for the farmer app: Home, Milk, Managers,
// Profile. Ionicons — filled when focused, outline when unfocused.
// GOOGLE THEME: tinted band bar (never white), active blueText, inactive
// textMuted — palette values flip for dark mode. Labels
// stay in Bricolage Grotesque semibold.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../src/i18n/common';

// Tab titles (English + Urdu).
const STR = {
  milk: { en: 'Milk', ur: 'دودھ' },
  managers: { en: 'Managers', ur: 'مینجرز' },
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

export default function TabsLayout() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: c.band,
          borderTopColor: c.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          elevation: 8,
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: c.blueText,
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
        name="milk"
        options={{
          title: t(STR.milk),
          tabBarIcon: makeIcon('water', 'water-outline'),
        }}
      />
      <Tabs.Screen
        name="managers"
        options={{
          title: t(STR.managers),
          tabBarIcon: makeIcon('people', 'people-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t(STR_COMMON.profile),
          tabBarIcon: makeIcon('person', 'person-outline'),
        }}
      />
    </Tabs>
  );
}
