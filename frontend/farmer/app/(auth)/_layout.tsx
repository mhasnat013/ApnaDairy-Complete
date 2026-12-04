// REDESIGN v2 (2026-12-04): no visual change needed — plain Stack, headers
// hidden; screens render their own UI. Staged unchanged.
// ApnaDairy — auth group layout (login, signup, OTP, continue-as, ...).
// Plain Stack; headers stay hidden, screens render their own UI.
import React from 'react';
import { Stack } from 'expo-router';

export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
