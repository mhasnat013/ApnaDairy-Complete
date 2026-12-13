// REDESIGN v2 (2026-12-04): no visual change needed — plain Stack, headers
// hidden; screens render their own UI. Staged unchanged.
// ApnaDairy — auth group layout (login, signup, OTP, continue-as, ...).
// Plain Stack; headers stay hidden, screens render their own UI.
import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';

export default function AuthLayout() {
  const { colors: c } = useTheme();
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}
    />
  );
}
