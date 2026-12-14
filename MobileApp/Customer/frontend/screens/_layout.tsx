// app/(customer)/_layout.tsx
// Bottom tab navigator for the customer app: Home, Category, Order,
// Rider, Profile. Marketplace is a tab (Category): it opens the
// marketplace route with the Category label. Cart is NOT a tab: it stays
// a page, reachable from the Orders header cart icon, so it is declared
// here with href: null like the other hidden routes. Rider tracking also
// stays reachable from Orders (order detail -> track); the rider tab
// shows the active delivery.
// Ionicons — filled when focused, outline when unfocused; Google
// retheme: tinted blue band bar, active tint blueText, inactive
// textMuted — all from the active palette via useTheme, so dark mode
// (deep navy) follows automatically. Labels stay
// in Bricolage Grotesque semibold.
// IMPORTANT (web): Expo Router adds every route file in this folder as a
// tab unless it is declared here with href: null. Every non-tab route is
// therefore declared below — an undeclared route reappears in the bar.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedTabIcon } from '@shared/components/common/Animated';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { font } from '@shared/theme/theme';
import { useTabBarMetrics, TAB_SCENE_BOTTOM_PADDING } from '@shared/utils/tabBar';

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

export default function CustomerTabsLayout() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { tabBarHeight, tabBarPaddingBottom } = useTabBarMetrics();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        // Safe-area aware: height includes the Android nav inset so the
        // system bar never overlaps labels; scene padding keeps screen
        // bottom buttons clear of the tab bar.
        sceneStyle: { paddingBottom: TAB_SCENE_BOTTOM_PADDING },
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.sectionBorder,
          borderTopWidth: 1,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          shadowColor: '#173a28', shadowOpacity: 0.12, shadowRadius: 10,
          shadowOffset: { width: 0, height: -3 }, elevation: 8,
          height: tabBarHeight,
          paddingTop: 6,
          paddingBottom: tabBarPaddingBottom,
          // No borderTopWidth: a 2px top border clips tab labels on web.
        },
        tabBarActiveTintColor: c.accentText,
        tabBarActiveBackgroundColor: c.accentTint,
        tabBarInactiveTintColor: c.textMuted,
        // Labels (EN + longer Urdu) must never clip (rider layout
        // standard): smaller fixed size, no font-scaling blow-up.
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontFamily: font.semibold,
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
          title: t({ en: 'Home', ur: 'ہوم' }),
          tabBarIcon: makeIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="marketplace"
        options={{
          title: t({ en: 'Category', ur: 'زمرہ' }),
          tabBarIcon: makeIcon('grid', 'grid-outline'),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t({ en: 'Orders', ur: 'آرڈرز' }),
          tabBarIcon: makeIcon('receipt', 'receipt-outline'),
        }}
      />
      <Tabs.Screen
        name="rider"
        options={{
          title: t({ en: 'Rider', ur: 'رائیڈر' }),
          tabBarIcon: makeIcon('bicycle', 'bicycle-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t({ en: 'Profile', ur: 'پروفائل' }),
          tabBarIcon: makeIcon('person', 'person-outline'),
        }}
      />
      {/* Hidden routes: reachable via navigation, never shown in the tab bar. */}
      <Tabs.Screen name="cart" options={{ href: null }} />
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="section" options={{ href: null }} />
      <Tabs.Screen name="checkout" options={{ href: null }} />
      <Tabs.Screen name="checkout/success" options={{ href: null }} />
      <Tabs.Screen name="marketplace/[id]" options={{ href: null }} />
      <Tabs.Screen name="shops/[id]" options={{ href: null }} />
      <Tabs.Screen name="orders/track" options={{ href: null }} />
      <Tabs.Screen name="orders/[id]" options={{ href: null }} />
      <Tabs.Screen name="orders/[id]/chat" options={{ href: null }} />
      <Tabs.Screen name="permanent" options={{ href: null }} />
      <Tabs.Screen name="profile/addresses" options={{ href: null }} />
      <Tabs.Screen name="profile/complaints" options={{ href: null }} />
      <Tabs.Screen name="profile/complaints/[id]" options={{ href: null }} />
      <Tabs.Screen name="profile/notifications" options={{ href: null }} />
      <Tabs.Screen name="profile/payments" options={{ href: null }} />
      <Tabs.Screen name="profile/verification" options={{ href: null }} />
      <Tabs.Screen name="profile/language" options={{ href: null }} />
      <Tabs.Screen name="profile/security" options={{ href: null }} />
      <Tabs.Screen name="profile/appearance" options={{ href: null }} />
      <Tabs.Screen name="verification" options={{ href: null }} />
      <Tabs.Screen name="wishlist" options={{ href: null }} />
      <Tabs.Screen name="manager-chat" options={{ href: null }} />
    </Tabs>
  );
}
