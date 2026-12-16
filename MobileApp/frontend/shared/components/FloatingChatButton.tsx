// FloatingChatButton — round AI-chatbot button, visible on every
// post-login app screen (all roles, tab screens and stack pages).
// Renders once in the root layout, next to the Stack, so it floats above
// every screen. Positioned bottom-right; sits ABOVE the tab bar on tab
// screens (tab-bar height + inset + 16) and 24 above the bottom edge on
// full-screen stack pages. Hidden on pre-app screens (boot/index,
// welcome, auth, onboarding, verification) and on ANY chat screen, so it
// can never sit on top of a chat input / Send button. Opens the top-level
// /chat route — no role's tab bar.
import React from 'react';
import { AppImage, registerPictureUrl } from '@shared/components/common/AppImage';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useTabBarMetrics } from '@shared/utils/tabBar';

// Tab-bar metrics shared with the (tabs)/(customer)/(rider) layouts
// (content height + Android nav inset).

// First segments of routes where the button must NOT appear.
const HIDDEN_FIRST_SEGMENTS = new Set([
  'welcome',
  '(auth)',
  'auth',
  'onboarding',
  'verification',
  'chat',
]);

// Groups whose screens sit inside a bottom tab navigator.
const TAB_GROUPS = new Set(['(tabs)', '(customer)', '(rider)']);

const AI_COW = registerPictureUrl(
  require('../../assets/ai-cow-v123.png'),
  'https://apnadairy-mobile-web.vercel.app/pictures/ai-cow-v123.png',
);

export function FloatingChatButton() {
  const { colors: c } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const { tabBarHeight, bottomInset } = useTabBarMetrics();

  // Boot/index screen has no segments yet — nothing to float over.
  if (!segments[0]) return null;
  // Pre-app screens.
  if (HIDDEN_FIRST_SEGMENTS.has(segments[0])) return null;
  if (segments.includes('onboarding')) return null;
  // NEVER on any chat screen — the button would sit on top of the chat
  // input / Send button: top-level /chat, the (tabs) assistant tab,
  // order chats (orders/[id]/chat) and rider chat. Any route segment
  // named 'chat' or 'assistant' hides it, whatever group it sits in.
  if (segments.includes('chat') || segments.includes('chats') || segments.includes('manager-chat') || segments.includes('assistant')) return null;

  const inTabs = TAB_GROUPS.has(segments[0]);
  const bottom = inTabs ? tabBarHeight + 12 : bottomInset + 20;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom }]}
    >
      <Pressable
        testID="floating-chat-button"
        accessibilityLabel="Open AI assistant"
        accessibilityRole="button"
        onPress={() => router.push('/chat')}
        style={[styles.button, { backgroundColor: c.primary, borderColor: c.accent, shadowColor: c.shadow }]}
      >
        <AppImage
          source={AI_COW}
          style={styles.cowImage}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    right: 16,
    zIndex: 50,
    elevation: 8,
  },
  button: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  cowImage: {
    width: 46,
    height: 46,
  },
});
