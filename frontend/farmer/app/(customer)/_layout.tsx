// app/(customer)/_layout.tsx
// Bottom tab navigator for the customer app: Home, Marketplace, Cart,
// Orders, Rider, Profile. Instagram-style 6-tab bar per the locked design.
// Ionicons — filled when focused, outline when unfocused; active tint is
// forest, inactive is sage. Styling follows the theme tokens; labels stay
// in Bricolage Grotesque semibold. Non-tab screens (search, checkout,
// wishlist, etc.) are hidden from the bar via href: null.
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
        name="marketplace"
        options={{
          title: 'Marketplace',
          tabBarIcon: makeIcon('storefront', 'storefront-outline'),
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
      {/* Non-tab screens: reachable via navigation, hidden from the tab bar. */}
      <Tabs.Screen name="search" options={{ href: null }} />
      <Tabs.Screen name="chat" options={{ href: null }} />
      <Tabs.Screen name="checkout" options={{ href: null }} />
      <Tabs.Screen name="permanent" options={{ href: null }} />
      <Tabs.Screen name="verification" options={{ href: null }} />
      <Tabs.Screen name="wishlist" options={{ href: null }} />
    </Tabs>
  );
}
