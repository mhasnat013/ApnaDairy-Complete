// BackButton — consistent top-corner back button, every role/screen
// (except tab roots). 44px touch target, forest disc, amber ring,
// chevron flips for Urdu RTL. router.back() with a safe fallback.
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

export function BackButton({ fallback = '/', light }: { fallback?: string; light?: boolean }) {
  const { colors: c } = useTheme();
  const { isRTL, t } = useLanguage();
  const router = useRouter();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(fallback as never);
  };
  return (
    <Pressable
      onPress={goBack}
      accessibilityRole="button"
      accessibilityLabel={t({ en: 'Back', ur: 'واپس' })}
      hitSlop={8}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: light ? 'rgba(255,255,255,0.16)' : c.primary, borderColor: c.secondary },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Ionicons name={isRTL ? 'chevron-forward' : 'chevron-back'} size={24} color={c.white} />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  btn: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: '#173a28', shadowOpacity: 0.25, shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
});
