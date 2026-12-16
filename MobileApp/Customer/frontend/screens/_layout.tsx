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
import { ColorValue, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnimatedTabIcon } from '@shared/components/common/Animated';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { font } from '@shared/theme/theme';
import { useTabBarMetrics, TAB_SCENE_BOTTOM_PADDING } from '@shared/utils/tabBar';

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

export default function CustomerTabsLayout() {
  const { colors: c, dark } = useTheme();
  const { t } = useLanguage();
  const { tabBarHeight, tabBarPaddingBottom } = useTabBarMetrics();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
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
        tabBarActiveTintColor: c.primaryDeep,
        tabBarItemStyle: { borderRadius: 999, marginHorizontal: 2, marginVertical: 4 },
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
          tabBarIcon: makeIcon('home', 'home-outline', TAB_GREEN),
          tabBarActiveTintColor: dark ? TAB_GREEN.labelDark : TAB_GREEN.label,
        }}
      />
      <Tabs.Screen
        name="marketplace"
        options={{
          title: t({ en: 'Category', ur: 'زمرہ' }),
          tabBarIcon: makeIcon('grid', 'grid-outline', TAB_BLUE),
          tabBarActiveTintColor: dark ? TAB_BLUE.labelDark : TAB_BLUE.label,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: t({ en: 'Orders', ur: 'آرڈرز' }),
          tabBarIcon: makeIcon('receipt', 'receipt-outline', TAB_AMBER),
          tabBarActiveTintColor: dark ? TAB_AMBER.labelDark : TAB_AMBER.label,
        }}
      />
      <Tabs.Screen
        name="rider"
        options={{
          title: t({ en: 'Rider', ur: 'رائیڈر' }),
          tabBarIcon: makeIcon('bicycle', 'bicycle-outline', TAB_RED),
          tabBarActiveTintColor: dark ? TAB_RED.labelDark : TAB_RED.label,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t({ en: 'Profile', ur: 'پروفائل' }),
          tabBarIcon: makeIcon('person', 'person-outline', TAB_PURPLE),
          tabBarActiveTintColor: dark ? TAB_PURPLE.labelDark : TAB_PURPLE.label,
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
