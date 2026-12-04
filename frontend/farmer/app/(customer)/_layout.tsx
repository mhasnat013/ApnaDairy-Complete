// app/(customer)/_layout.tsx
// Bottom tab navigator for the customer app: Home, Cart, Orders,
// Rider, Profile. Marketplace is NOT a tab: it stays a page, reachable
// from the Home screen's Marketplace card and from home search
// navigation, so it is declared here with href: null like the other
// hidden routes. Rider tracking also stays reachable from Orders
// (order detail -> track); the rider tab shows the active delivery.
// Ionicons — filled when focused, outline when unfocused; active tint is
// forest, inactive is sage. Styling follows the theme tokens; labels stay
// in Bricolage Grotesque semibold.
// IMPORTANT (web): Expo Router adds every route file in this folder as a
// tab unless it is declared here with href: null. Every non-tab route is
// therefore declared below — an undeclared route reappears in the bar.
import React from 'react';
import { Tabs } from 'expo-router';
import { ColorValue } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../src/theme/colors';
import { font } from '../../src/theme/theme';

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

export default function CustomerTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.cream,
          borderTopColor: colors.line,
        },
        tabBarActiveTintColor: colors.forest,
        tabBarInactiveTintColor: colors.sage,
        tabBarLabelStyle: {
          fontFamily: font.semibold,
          fontSize: 13,
        },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Home',
          tabBarIcon: makeIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: 'Cart',
          tabBarIcon: makeIcon('cart', 'cart-outline'),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Orders',
          tabBarIcon: makeIcon('receipt', 'receipt-outline'),
        }}
      />
      <Tabs.Screen
        name="rider"
        options={{
          title: 'Rider',
          tabBarIcon: makeIcon('bicycle', 'bicycle-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: makeIcon('person', 'person-outline'),
        }}
      />
      {/* Hidden routes: reachable via navigation, never shown in the tab bar. */}
      <Tabs.Screen name="marketplace" options={{ href: null }} />
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{ href: null }} />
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
      <Tabs.Screen name="verification" options={{ href: null }} />
      <Tabs.Screen name="wishlist" options={{ href: null }} />
    </Tabs>
  );
}
