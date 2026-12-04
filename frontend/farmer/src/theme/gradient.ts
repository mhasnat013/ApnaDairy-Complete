// src/theme/gradient.ts
// Green-gradient background helper. Web gets a CSS linear gradient;
// native gets solid forest (expo-linear-gradient is NOT installed —
// do not add it). Use as: style={[styles.hero, gradientBackground]}.
import { Platform, ViewStyle } from 'react-native';
import { colors } from './colors';

export const gradientBackground: ViewStyle =
  Platform.OS === 'web'
    ? ({
        backgroundImage:
          'linear-gradient(135deg, #2e7d4f 0%, #1f4d36 55%, #173a28 100%)',
      } as unknown as ViewStyle)
    : { backgroundColor: colors.forest };
