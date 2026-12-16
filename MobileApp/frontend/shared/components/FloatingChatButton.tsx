// FloatingChatButton — round AI-chatbot button, visible on every
// post-login app screen (all roles, tab screens and stack pages).
// Renders once in the root layout, next to the Stack, so it floats above
// everything. DRAGGABLE (Hasnat 2026-12-16): the user can drag it
// up/down/anywhere on screen; a plain tap still opens /chat. It takes
// no layout space — absolute positioned, cow picture fills the whole
// circular button (cover), no rectangular blank area around/below it.
// Hidden on pre-app screens and on ANY chat screen.
import React, { useRef } from 'react';
import { AppImage, registerPictureUrl } from '@shared/components/common/AppImage';
import {
  Animated,
  Dimensions,
  PanResponder,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useTabBarMetrics } from '@shared/utils/tabBar';

const HIDDEN_FIRST_SEGMENTS = new Set([
  'welcome',
  '(auth)',
  'auth',
  'onboarding',
  'verification',
  'chat',
]);

const TAB_GROUPS = new Set(['(tabs)', '(customer)', '(rider)']);

const AI_COW = registerPictureUrl(
  require('../../assets/ai-cow-v123.png'),
  'https://apnadairy-mobile-web.vercel.app/pictures/ai-cow-v123.png',
);

const SIZE = 56;
const EDGE = 16;

export function FloatingChatButton() {
  const { colors: c } = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const { tabBarHeight, bottomInset } = useTabBarMetrics();

  // Drag offset from the default bottom-right anchor; persists across
  // screens because this component lives in the root layout.
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const offset = useRef({ x: 0, y: 0 });
  const dragged = useRef(false);

  const inTabs = TAB_GROUPS.has(segments[0] ?? '');
  const bottom = inTabs ? tabBarHeight + 10 : bottomInset + 16;

  const responder = useRef(
    PanResponder.create({
      // Only claim the gesture once it is clearly a drag, so a plain
      // tap still reaches the Pressable below.
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6,
      onPanResponderGrant: () => {
        dragged.current = true;
        pan.setOffset(offset.current);
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event(
        [null, { dx: pan.x, dy: pan.y }],
        { useNativeDriver: false },
      ),
      onPanResponderRelease: (_e, g) => {
        pan.flattenOffset();
        const { width, height } = Dimensions.get('window');
        // Clamp inside the screen: default anchor is right/bottom, so
        // x can only go left, y mostly up (a little down to the edge).
        const x = Math.min(0, Math.max(-(width - SIZE - EDGE * 2), offset.current.x + g.dx));
        const y = Math.min(0, Math.max(-(height - SIZE - 120), offset.current.y + g.dy));
        offset.current = { x, y };
        Animated.spring(pan, {
          toValue: { x, y },
          useNativeDriver: false,
          friction: 7,
        }).start();
        // Let the tap that ends this drag be ignored once.
        setTimeout(() => { dragged.current = false; }, 50);
      },
      onPanResponderTerminate: () => {
        pan.flattenOffset();
        setTimeout(() => { dragged.current = false; }, 50);
      },
    }),
  ).current;

  if (!segments[0]) return null;
  if (HIDDEN_FIRST_SEGMENTS.has(segments[0])) return null;
  if (segments.includes('onboarding')) return null;
  if (segments.includes('chat') || segments.includes('chats') || segments.includes('manager-chat') || segments.includes('assistant')) return null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.host,
        { bottom, transform: pan.getTranslateTransform() },
      ]}
      {...responder.panHandlers}
    >
      <Pressable
        testID="floating-chat-button"
        accessibilityLabel="Open AI assistant"
        accessibilityRole="button"
        onPress={() => {
          if (dragged.current) return;
          router.push('/chat');
        }}
        style={[styles.button, { backgroundColor: c.primary, borderColor: c.accent, shadowColor: c.shadow }]}
      >
        <AppImage
          source={AI_COW}
          style={styles.cowImage}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    right: EDGE,
    width: SIZE,
    height: SIZE,
    overflow: 'visible',
    zIndex: 50,
    elevation: 50,
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  // Cow fills the entire inner circle — no blank ring/rectangle.
  cowImage: {
    width: SIZE - 4,
    height: SIZE - 4,
    borderRadius: (SIZE - 4) / 2,
  },
});
