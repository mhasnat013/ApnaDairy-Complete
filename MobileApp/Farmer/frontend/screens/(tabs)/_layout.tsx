// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// app/(tabs)/_layout.tsx
// Bottom tab navigator for the farmer app: Home, Milk, Managers,
// Profile. Ionicons — filled when focused, outline when unfocused; active
// tint is forest, inactive is sage. Styling follows the theme tokens; labels
// stay in Bricolage Grotesque semibold.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedTabIcon } from '@shared/components/common/Animated';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { useTabBarMetrics, TAB_SCENE_BOTTOM_PADDING } from '@shared/utils/tabBar';

// Tab titles (English + Urdu).
const STR = {
  milk: { en: 'Milk', ur: 'دودھ' },
  managers: { en: 'Managers', ur: 'مینجرز' },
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

export default function TabsLayout() {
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
          backgroundColor: c.background,
          borderTopColor: c.secondary,
          borderTopWidth: 1, // 2px top border clips tab labels on web
          height: tabBarHeight,
          paddingTop: 6,
          paddingBottom: tabBarPaddingBottom,
          elevation: 8,
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 8,
        },
        tabBarActiveTintColor: c.primaryDeep,
        tabBarActiveBackgroundColor: c.secondary,
        tabBarItemStyle: { borderRadius: 16, marginHorizontal: 4, marginVertical: 4 },
        tabBarInactiveTintColor: c.textMuted,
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
