// Account security: change password + read-only account protection rows.
// No new backend. Change password reuses the existing reset flow:
// customers use the auth forgot-password flow, farmers use their existing
// change-password screen (role=farmer param from the farmer Profile tab).
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { getProfile } from '@customer/services/accountService';
import { getProfile as getFarmerProfile } from '@farmer/services/farmerService';
import { clearSession } from '@shared/api/client';

const STR: Record<string, LangEntry> = {
  title: { en: 'Security', ur: 'سیکیورٹی' },
  subtitle: { en: 'Password and account protection', ur: 'پاس ورڈ اور اکاؤنٹ کی حفاظت' },
  changePassword: { en: 'Change password', ur: 'پاس ورڈ تبدیل کریں' },
  changeHintFarmer: { en: 'Update your account password', ur: 'اپنے اکاؤنٹ کا پاس ورڈ اپ ڈیٹ کریں' },
  changeHintCustomer: { en: 'Reset your password by email', ur: 'ای میل کے ذریعے اپنا پاس ورڈ ری سیٹ کریں' },
  verificationStatus: { en: 'Verification status', ur: 'تصدیق کی حیثیت' },
  signedInAs: { en: 'Signed in as', ur: 'لاگ ان بطور' },
  loginProtection: { en: 'Login protection', ur: 'لاگ ان کی حفاظت' },
  passwordProtected: { en: 'Password protected', ur: 'پاس ورڈ سے محفوظ' },
  note: {
    en: 'Keep your password private. ApnaDairy will never ask for it.',
    ur: 'اپنا پاس ورڈ خفیہ رکھیں۔ اپنا ڈیری آپ سے کبھی پاس ورڈ نہیں مانگے گا۔',
  },
  verifiedFarmer: { en: 'Verified farmer', ur: 'تصدیق شدہ کسان' },
  rejected: { en: 'Verification rejected', ur: 'تصدیق مسترد کر دی گئی' },
  inReview: { en: 'Verification in review', ur: 'تصدیق جائزے میں ہے' },
  incomplete: { en: 'Verification incomplete', ur: 'تصدیق نامکمل ہے' },
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function farmerStatusEntry(status: string): LangEntry {
  if (status === 'APPROVED') return STR.verifiedFarmer;
  if (status === 'REJECTED') return STR.rejected;
  if (status === 'SUBMITTED' || status === 'PENDING') return STR.inReview;
  return STR.incomplete;
}

export default function SecurityScreen() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const isFarmer = role === 'farmer';
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const [status, setStatus] = useState<string | null>(null);
  const [statusEntry, setStatusEntry] = useState<LangEntry | null>(null);
  const [signedInAs, setSignedInAs] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      if (isFarmer) {
        const f = await getFarmerProfile();
        setStatusEntry(farmerStatusEntry(f.verificationStatus));
        setSignedInAs(f.phone || null);
      } else {
        const p = await getProfile();
        setStatus(p.verification_status || 'pending');
        setSignedInAs(p.email || p.phone || null);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      showPopup(t(STR_COMMON.error), friendlyErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [isFarmer, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const changePasswordRoute = isFarmer ? '/profile/change-password' : '/(auth)/forgot-password';

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.success} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <Card style={[styles.card, { backgroundColor: c.surface }]}>
            {/* Amber accent bar — the card opens on the secondary colour. */}
            <View style={styles.accentBar} />
            <Pressable style={styles.row} onPress={() => router.push(changePasswordRoute as never)}>
              <View style={styles.info}>
                <Text style={styles.label}>{t(STR.changePassword)}</Text>
                <Text style={styles.hint}>{t(isFarmer ? STR.changeHintFarmer : STR.changeHintCustomer)}</Text>
              </View>
              <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={22} color={c.accentText} />
            </Pressable>
          </Card>

          <Card style={[styles.card, { backgroundColor: c.surface }]}>
            <View style={[styles.row, styles.divider]}>
              <Text style={styles.label}>{t(STR.verificationStatus)}</Text>
              <Text style={styles.value}>{statusEntry ? t(statusEntry) : (status || '—')}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.label}>{t(STR.signedInAs)}</Text>
              <Text style={styles.value}>{signedInAs || '—'}</Text>
            </View>
          </Card>

          <Card style={[styles.card, { backgroundColor: c.surface }]}>
            <View style={styles.row}>
              <Text style={styles.label}>{t(STR.loginProtection)}</Text>
              <Text style={styles.value}>{t(STR.passwordProtected)}</Text>
            </View>
          </Card>

          <View style={styles.noteBox}>
            <Text style={styles.note}>{t(STR.note)}</Text>
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32, paddingTop: 4 },
    card: {
      marginBottom: 16, paddingVertical: 0, paddingHorizontal: 16,
      borderWidth: 1, borderColor: c.border,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 }, elevation: 1,
    },
    accentBar: { backgroundColor: c.accent, borderRadius: 4, height: 8, width: 64, marginBottom: 4 },
    row: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingVertical: 16, minHeight: 56,
    },
    divider: { borderBottomWidth: 1, borderBottomColor: c.border },
    info: { flex: 1, marginRight: 12 },
    label: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    hint: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    value: { fontSize: 14, color: c.textMuted, textTransform: 'capitalize', textAlign: 'right', flexShrink: 1 },
    chevron: { fontSize: 24, color: c.success },
    noteBox: { backgroundColor: c.accentTint, borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 14, marginTop: 12 },
    note: { fontSize: 14, color: c.accentText, lineHeight: 20 },
  });
}
