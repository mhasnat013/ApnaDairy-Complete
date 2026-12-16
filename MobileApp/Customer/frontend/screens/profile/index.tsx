// Customer profile tab: identity card (photo avatar), verification banner,
// grouped menu. Photo upload: picker -> uploadCustomerPhoto() (Supabase
// bucket `customer-avatars`, mobile project) -> PATCH photo_url on the
// profile. ⚠️ FLAG: customer_profiles has NO photo_url column until
// database/customer/10_customer_photo_url.sql is run in the mobile Supabase
// project AND the B2C backend accepts photo_url on PATCH /api/v1/profile/;
// until then the save fails (upload still lands in storage) and the avatar
// falls back to the initial letter.
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { ProfilePhotoPicker } from '@shared/components/ProfilePhotoPicker';
import { ConfirmDialog } from '@shared/components/common/ConfirmDialog';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import { getProfile, logout, type CustomerProfile } from '@customer/services/accountService';
import { uploadCustomerPhoto, cachedCustomerPhoto } from '@customer/services/profilePhotoService';
import { clearSession } from '@shared/api/client';

// Backend does not return photo_url until the column + PATCH support land;
// keep it optional so the screen works before and after.
type ProfileWithPhoto = CustomerProfile & { photo_url?: string | null };

const STR: Record<string, LangEntry> = {
  title: { en: 'Profile', ur: 'پروفائل' },
  subtitle: { en: 'ApnaDairy', ur: 'اپنا ڈیری' },
  customer: { en: 'Customer', ur: 'گاہک' },
  verified: { en: '✓ Verified', ur: '✓ تصدیق شدہ' },
  verifiedApproved: { en: 'Verified', ur: 'تصدیق شدہ' },
  rejected: { en: 'Rejected', ur: 'مسترد' },
  submitted: { en: 'Submitted', ur: 'جمع کرایا گیا' },
  inReview: { en: 'Under review', ur: 'جائزے میں ہے' },
  pending: { en: 'Pending verification', ur: 'تصدیق باقی ہے' },
  completeVerification: { en: 'Complete verification', ur: 'تصدیق مکمل کریں' },
  account: { en: 'Account', ur: 'اکاؤنٹ' },
  settings: { en: 'Settings & Preferences', ur: 'ترتیبات اور ترجیحات' },
  support: { en: 'Support', ur: 'مدد' },
  addresses: { en: 'Addresses', ur: 'پتے' },
  addressesHint: { en: 'Delivery addresses', ur: 'ڈیلیوری کے پتے' },
  payments: { en: 'Payments', ur: 'ادائیگیاں' },
  paymentsHint: { en: 'Payment history and outstanding dues', ur: 'ادائیگی کی تاریخ اور واجب الادا رقم' },
  complaints: { en: 'Complaints', ur: 'شکایات' },
  complaintsHint: { en: 'File a complaint', ur: 'شکایت درج کریں' },
  verification: { en: 'Verification', ur: 'تصدیق' },
  verificationHint: { en: 'Account verification', ur: 'اکاؤنٹ کی تصدیق' },
  permanent: { en: 'Permanent customer', ur: 'مستقل گاہک' },
  permanentHint: { en: 'Monthly subscription', ur: 'ماہانہ رکنیت' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  notificationsHint: { en: 'Order updates', ur: 'آرڈر کی تازہ ترین معلومات' },
  language: { en: 'Language', ur: 'زبان' },
  languageHint: { en: 'English', ur: 'انگریزی' },
  languageHintUr: { en: 'Urdu', ur: 'اردو' },
  security: { en: 'Security', ur: 'سیکیورٹی' },
  securityHint: { en: 'Password and account protection', ur: 'پاس ورڈ اور اکاؤنٹ کی حفاظت' },
  darkMode: { en: 'Dark Mode', ur: 'ڈارک موڈ' },
  darkModeHint: { en: 'Profile screens appearance', ur: 'پروفائل اسکرینوں کی صورت' },
  helpCenter: { en: 'Help center', ur: 'مدد مرکز' },
  helpCenterHint: { en: 'Get help with your account', ur: 'اپنے اکاؤنٹ کے لیے مدد حاصل کریں' },
  reportBug: { en: 'Report a bug', ur: 'خرابی کی اطلاع دیں' },
  reportBugHint: { en: 'Tell us about a problem', ur: 'ہمیں کسی مسئلے کے بارے میں بتائیں' },
  logoutTitle: { en: 'Logout', ur: 'لاگ آؤٹ' },
  logoutConfirm: { en: 'Are you sure you want to log out?', ur: 'کیا آپ واقعی لاگ آؤٹ کرنا چاہتے ہیں؟' },
  photoSaved: { en: 'Profile photo updated.', ur: 'پروفائل تصویر اپ ڈیٹ ہو گئی۔' },
  photoFailed: { en: 'Photo upload failed.', ur: 'تصویر اپ لوڈ نہیں ہو سکی۔' },
};

interface MenuItem {
  label: LangEntry;
  hint: LangEntry;
  route: string;
}

function statusEntry(status: string): LangEntry {
  switch (status) {
    case 'approved': return STR.verifiedApproved;
    case 'rejected': return STR.rejected;
    case 'submitted': return STR.submitted;
    case 'in_review': return STR.inReview;
    default: return STR.pending;
  }
}

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function CustomerProfileScreen() {
  const router = useRouter();
  const { colors: c } = useTheme();
  const { lang, t, isRTL } = useLanguage();
  const [profile, setProfile] = useState<ProfileWithPhoto | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      const p = (await getProfile()) as ProfileWithPhoto;
      setProfile(p);
      // Server photo wins; local cache keeps it showing until the
      // photo_url column/save lands server-side (SQL 19).
      if (p.photo_url) setPhotoUri(p.photo_url);
      else if (p.id) {
        const cached = await cachedCustomerPhoto(p.id);
        if (cached) setPhotoUri(cached);
      }
    } catch (e) {
      // 401: the global B2C handler is not registered for these calls, so
      // redirect here instead of rendering the placeholder profile.
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      showPopup(t(STR_COMMON.error), friendlyErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [router, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onPhotoPicked = async (compressedUri: string) => {
    if (!profile?.id || uploadingPhoto) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadCustomerPhoto(profile.id, compressedUri);
      setPhotoUri(url);
    } catch (e) {
      showPopup(t(STR.photoFailed), friendlyErrorMessage(e));
    } finally {
      setUploadingPhoto(false);
    }
  };

  // LOGOUT 2026-12-05 (mobile-issues fix): the old Alert.alert confirm
  // is a NO-OP on web (react-native-web implements Alert.alert as an
  // empty function), so tapping Logout did nothing at all. The confirm
  // is now the shared in-app ConfirmDialog (plain Modal, works on web
  // and native); the sign-out itself is unchanged.
  const handleLogout = () => setConfirmLogout(true);
  const doLogout = () => {
    setConfirmLogout(false);
    void (async () => {
      try { await logout(); } catch { /* stateless anyway */ }
      await clearSession();
      router.replace('/(auth)/login');
    })();
  };

  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || t(STR.customer);
  const status = profile?.verification_status || 'pending';
  const verified = status === 'approved';

  const ACCOUNT: MenuItem[] = [
    { label: STR.addresses, hint: STR.addressesHint, route: '/(customer)/profile/addresses' },
    { label: STR.payments, hint: STR.paymentsHint, route: '/(customer)/profile/payments' },
    { label: STR.complaints, hint: STR.complaintsHint, route: '/(customer)/profile/complaints' },
    { label: STR.verification, hint: STR.verificationHint, route: '/(customer)/verification' },
    { label: STR.permanent, hint: STR.permanentHint, route: '/(customer)/permanent' },
  ];
  const SETTINGS: MenuItem[] = [
    { label: STR.notifications, hint: STR.notificationsHint, route: '/(customer)/profile/notifications' },
    { label: STR.language, hint: lang === 'ur' ? STR.languageHintUr : STR.languageHint, route: '/(customer)/profile/language' },
    { label: STR.security, hint: STR.securityHint, route: '/(customer)/profile/security' },
    { label: STR.darkMode, hint: STR.darkModeHint, route: '/(customer)/profile/appearance' },
  ];
  const SUPPORT: MenuItem[] = [
    { label: STR.helpCenter, hint: STR.helpCenterHint, route: '/(customer)/profile/complaints' },
    { label: STR.reportBug, hint: STR.reportBugHint, route: '/(customer)/profile/complaints' },
  ];

  // Google retheme: each profile section gets its own colour identity —
  // Account blue, Settings green, Support yellow — tint card, hue top
  // border, tint chip with *Text label, hue dot before each row.
  const renderGroup = (
    title: LangEntry,
    items: MenuItem[],
    tint: string,
    hue: string,
    hueText: string,
  ) => (
    <View key={title.en} style={styles.group}>
      <View style={[styles.groupChip, { backgroundColor: tint, borderColor: hue }]}>
        <Text style={[styles.groupTitle, { color: hueText }]}>{t(title)}</Text>
      </View>
      <Card style={[styles.groupCard, { backgroundColor: tint, borderTopColor: hue, borderLeftWidth: 5, borderLeftColor: hue, borderWidth: 1.5 }]}>
        {items.map((item, i) => (
          <Pressable
            key={item.route + item.label.en}
            style={[styles.menuRow, i < items.length - 1 && styles.menuDivider]}
            onPress={() => router.push(item.route as never)}
          >
            <View style={[styles.accentDot, { backgroundColor: hue }]} />
            <View style={styles.menuText}>
              <Text style={styles.menuLabel}>{t(item.label)}</Text>
              <Text style={styles.menuHint}>{t(item.hint)}</Text>
            </View>
            <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={22} color={c.accentText} />
          </Pressable>
        ))}
      </Card>
    </View>
  );

  return (
    <Screen hideBack title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {/* Deep-blue identity card: white name + contact lines on the
              primaryDeep fill, tinted status banner inside. */}
          <Card style={[styles.headerCard, { backgroundColor: c.primaryDeep }]}>
            <View style={styles.identityRow}>
              <ProfilePhotoPicker photoUri={photoUri} onPicked={(uri) => { void onPhotoPicked(uri); }} size={72} />
              <View style={styles.identityText}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.sub}>{profile?.phone || ''}</Text>
                <Text style={styles.sub}>{profile?.email || ''}</Text>
              </View>
            </View>
            {uploadingPhoto && <Text style={styles.uploading}>{t(STR_COMMON.loading)}</Text>}
            {verified && (
              <View style={styles.verifiedPill}>
                <Text style={styles.verifiedPillText}>{t(STR.verified)}</Text>
              </View>
            )}
            <View style={[styles.banner, { backgroundColor: verified ? c.greenTint : c.accentTint, borderColor: verified ? c.success : c.secondary }]}>
              <Text style={[styles.bannerText, { color: verified ? c.greenText : c.yellowText }]}>
                {t(statusEntry(status))}
              </Text>
              {!verified && (
                <Pressable onPress={() => router.push('/(customer)/verification' as never)}>
                  <Text style={styles.bannerLink}>{t(STR.completeVerification)}</Text>
                </Pressable>
              )}
            </View>
          </Card>

          {renderGroup(STR.account, ACCOUNT, c.card, c.secondary, c.accentText)}
          {renderGroup(STR.settings, SETTINGS, c.card, c.primary, c.greenText)}
          {renderGroup(STR.support, SUPPORT, c.card, c.secondary, c.accentText)}

          <Pressable style={[styles.logoutRow, { backgroundColor: c.redTint, borderColor: c.danger }]} onPress={handleLogout}>
            <Text style={styles.logoutLabel}>{t(STR_COMMON.logout)}</Text>
          </Pressable>
        </ScrollView>
      )}
      <ConfirmDialog
        visible={confirmLogout}
        title={t(STR.logoutTitle)}
        message={t(STR.logoutConfirm)}
        confirmLabel={t(STR_COMMON.logout)}
        cancelLabel={t(STR_COMMON.cancel)}
        onConfirm={doLogout}
        onCancel={() => setConfirmLogout(false)}
        destructive
      />
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    // FAB CLEARANCE 2026-12-05 (mobile-issues fix): the floating cow
    // button sits 80px above the bottom edge on tab screens (64px tab
    // bar + 16). With only 32px of bottom padding the Logout button
    // ended up underneath it when scrolled to the bottom. 112px keeps
    // Logout ~25px clear of the button's top edge.
    scroll: { paddingBottom: 20 }, // compact: no reserved blank band for floating chatbot button
    headerCard: {
      marginBottom: 16, borderWidth: 1, borderColor: c.border,
      shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 }, elevation: 2,
    },
    identityRow: { flexDirection: 'row', alignItems: 'center' },
    identityText: { flex: 1, marginLeft: 16 },
    name: { fontSize: 20, color: c.white, fontFamily: 'BricolageGrotesque_700Bold' },
    sub: { fontSize: 14, color: c.white, marginTop: 2 },
    uploading: { fontSize: 13, color: c.white, marginTop: 8 },
    verifiedPill: {
      alignSelf: 'flex-start', marginTop: 12, backgroundColor: c.primary,
      borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5,
    },
    // Text on the filled verified-blue pill: c.white (theme token) — white
    // in BOTH modes; c.surface is a tint and unreadable here.
    verifiedPillText: { color: c.white, fontSize: 13, fontWeight: '700' },
    banner: {
      marginTop: 12, borderWidth: 1.5, borderRadius: 16, padding: 12,
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    },
    bannerText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
    bannerLink: { fontSize: 14, fontWeight: '600', color: c.accentText, textDecorationLine: 'underline' },
    group: { marginTop: 24 },
    groupChip: {
      backgroundColor: c.card, borderWidth: 1, borderColor: c.secondary,
      borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6,
      alignSelf: 'flex-start', marginBottom: 8, marginLeft: 4,
    },
    groupTitle: {
      fontSize: 15, color: c.accentText, fontFamily: 'BricolageGrotesque_700Bold',
    },
    groupCard: {
      paddingVertical: 0, paddingHorizontal: 16,
      borderWidth: 1, borderColor: c.border,
      borderTopWidth: 4, borderTopColor: c.secondary,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 }, elevation: 1,
    },
    accentDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.secondary, marginRight: 12 },
    menuRow: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingVertical: 16, minHeight: 56,
    },
    menuDivider: { borderBottomWidth: 1, borderBottomColor: c.border },
    menuText: { flex: 1, marginRight: 12 },
    menuLabel: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    menuHint: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    chevron: { fontSize: 24, color: c.greenText },
    logoutRow: {
      borderRadius: 20, padding: 16, marginTop: 24, alignItems: 'center',
      borderWidth: 1, borderColor: c.danger, backgroundColor: c.redTint,
    },
    logoutLabel: { fontSize: 16, color: c.redText, fontFamily: 'BricolageGrotesque_700Bold' },
  });
}
