// Shared press feedback: scale ~0.97 + slight opacity dip, one place for all
// tappables. Static style is applied after the animated style, so a disabled
// dim (opacity in the static style) always wins over the press animation.
import React from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  FadeIn,
  SlideInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const AnimatedPressableBase = Animated.createAnimatedComponent(Pressable);
const spring = { damping: 18, stiffness: 400 };

type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

export function AnimatedPressable({ style, onPressIn, onPressOut, children, ...rest }: Props) {
  const pressed = useSharedValue(false);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(pressed.value ? 0.97 : 1, spring) }],
    opacity: withSpring(pressed.value ? 0.85 : 1, spring),
  }));
  return (
    <AnimatedPressableBase
      {...rest}
      onPressIn={(e) => { pressed.value = true; onPressIn?.(e); }}
      onPressOut={(e) => { pressed.value = false; onPressOut?.(e); }}
      style={[animatedStyle, style]}
    >
      {children}
    </AnimatedPressableBase>
  );
}

// Screen-enter presets (used from Batch 2 on): fade in, and rise from the bottom.
export const enterFade = FadeIn.duration(250);
export const enterSlideUp = SlideInDown.duration(300);
