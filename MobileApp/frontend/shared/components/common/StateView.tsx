// StateView — one honest loading/empty/error/success panel for all roles.
import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Pulse } from '@shared/components/common/Animated';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { AppButton } from './AppButton';

const STR = {
  loading: { en: 'Loading…', ur: 'لوڈ ہو رہا ہے…' },
  retry: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
};
export function StateView({ kind, title, message, actionLabel, onAction }: {
  kind: 'loading' | 'empty' | 'error' | 'success';
  title?: string; message?: string; actionLabel?: string; onAction?: () => void;
}) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const meta = {
    loading: { icon: null, bg: c.infoTint, fg: c.infoText },
    empty: { icon: 'basket-outline', bg: c.accentTint, fg: c.accentText },
    error: { icon: 'alert-circle-outline', bg: c.errorTint, fg: c.errorText },
    success: { icon: 'checkmark-circle-outline', bg: c.successTint, fg: c.greenText },
  }[kind];
  return (
    <View style={[styles.wrap, { backgroundColor: c.card, borderColor: c.sectionBorder, shadowColor: c.shadow }]}>
      <View style={[styles.disc, { backgroundColor: meta.bg }]}>
        {kind === 'loading'
          ? <Pulse><ActivityIndicator color={c.greenText} size="large" /></Pulse>
          : <Ionicons name={meta.icon as never} size={30} color={meta.fg} />}
      </View>
      <Text style={[styles.title, { color: c.text }]}>{title ?? (kind === 'loading' ? t(STR.loading) : '')}</Text>
      {message ? <Text style={[styles.message, { color: c.textMuted }]}>{message}</Text> : null}
      {onAction ? (
        <View style={styles.action}>
          <AppButton label={actionLabel ?? t(STR.retry)} onPress={onAction} variant={kind === 'error' ? 'primary' : 'secondary'} />
        </View>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32, borderWidth: 1, borderRadius: 24, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3, marginHorizontal: 16, marginVertical: 16 },
  disc: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
  message: { fontSize: 14, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  action: { marginTop: 20, width: '100%' },
});
