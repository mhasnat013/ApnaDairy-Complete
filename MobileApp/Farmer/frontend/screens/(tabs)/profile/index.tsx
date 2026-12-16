// REDESIGN v4 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// v4 deepening: amber group-label chips + amber edge on the verification
// card, over the profile worker's borders/spacing fixes (kept as-is).
// Farmer Profile tab: identity header, verification card, grouped hub menu, logout.
import React, { useCallback, useState } from 'react';
import {
  View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { Card } from '@shared/components/common/Card';
import { ProfilePhotoPicker } from '@shared/components/ProfilePhotoPicker';
import { listDocuments, uploadDocument } from '@farmer/services/documentsService';
import { StatusBadge } from '@shared/components/common/StatusBadge';
import { AppButton } from '@shared/components/common/AppButton';
import { ConfirmDialog } from '@shared/components/common/ConfirmDialog';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { FarmerBanner, FarmerIconDisc } from '@farmer/components/FarmerBits';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { signOutReal } from '@shared/services/authService';
import { getProfile } from '@farmer/services/farmerService';
import type { Farmer } from '@farmer/types/farmerModels';

// GOOGLE THEME: deep-blue identity header (white text), section groups
// rotate blue/green/yellow tints with matching pure-hue chips/edges,
// verification card tinted by status. No white cards.

// User-visible strings (English + Urdu) for this screen.
const STR = {
  profile: { en: 'Profile', ur: 'پروفائل' },
  account: { en: 'Account', ur: 'اکاؤنٹ' },
  settings: { en: 'Settings & Preferences', ur: 'ترتیبات اور ترجیحات' },
  support: { en: 'Support', ur: 'مدد' },
  verificationStatus: { en: 'Verification status', ur: 'تصدیق کی صورتحال' },
  viewVerification: { en: 'View verification status', ur: 'تصدیق کی صورتحال دیکھیں' },
  logout: { en: 'Log out', ur: 'لاگ آؤٹ' },
  logoutConfirm: { en: 'Are you sure you want to log out?', ur: 'کیا آپ واقعی لاگ آؤٹ کرنا چاہتے ہیں؟' },
  cancel: { en: 'Cancel', ur: 'منسوخ کریں' },
  personal: { en: 'Personal details', ur: 'ذاتی تفصیلات' },
  farm: { en: 'Farm details', ur: 'فارم کی تفصیلات' },
  myDocs: { en: 'My documents', ur: 'میری دستاویزات' },
  payments: { en: 'Payments', ur: 'ادائیگیاں' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  language: { en: 'Language', ur: 'زبان' },
  security: { en: 'Security', ur: 'سیکیورٹی' },
  darkMode: { en: 'Dark Mode', ur: 'ڈارک موڈ' },
  changePassword: { en: 'Change password', ur: 'پاس ورڈ تبدیل کریں' },
  complaints: { en: 'Complaints', ur: 'شکایات' },
  helpCenter: { en: 'Help center', ur: 'مدد مرکز' },
  reportBug: { en: 'Report a bug', ur: 'خرابی کی اطلاع دیں' },
  verifiedFarmer: { en: 'Verified farmer', ur: 'تصدیق شدہ کسان' },
  rejected: { en: 'Verification rejected', ur: 'تصدیق مسترد کر دی گئی' },
  inReview: { en: 'Verification in review', ur: 'تصدیق زیر جائزہ ہے' },
  incomplete: { en: 'Verification incomplete', ur: 'تصدیق نامکمل ہے' },
  approvedMsg: { en: 'Your profile is approved. You can sell milk to your manager.', ur: 'آپ کا پروفائل منظور ہو گیا ہے۔ آپ اپنے مینیجر کو دودھ بیچ سکتے ہیں۔' },
  rejectedMsg: { en: 'Your documents were rejected. Check the details and resubmit.', ur: 'آپ کی دستاویزات مسترد کر دی گئیں۔ تفصیلات چیک کریں اور دوبارہ جمع کرائیں۔' },
  pendingMsg: { en: 'Your documents are being reviewed. This usually takes 1-2 days.', ur: 'آپ کی دستاویزات کا جائزہ لیا جا رہا ہے۔ اس میں عام طور پر 1 سے 2 دن لگتے ہیں۔' },
  incompleteMsg: { en: 'Complete your profile and upload documents to get verified.', ur: 'تصدیق کے لیے اپنا پروفائل مکمل کریں اور دستاویزات اپ لوڈ کریں۔' },
};


/** Hub menu rows and their routes, grouped. `key` is a STR key. */
const MENU_ICONS: Record<string, string> = { personal: 'person-outline', farm: 'leaf-outline', myDocs: 'document-text-outline', payments: 'wallet-outline', notifications: 'notifications-outline', language: 'language-outline', security: 'shield-checkmark-outline', darkMode: 'moon-outline', changePassword: 'key-outline', complaints: 'chatbubble-ellipses-outline', helpCenter: 'help-circle-outline', reportBug: 'bug-outline' };

const ACCOUNT: Array<{ key: string; route: string }> = [
  { key: 'personal', route: '/profile/edit-personal' },
  { key: 'farm', route: '/profile/edit-farm' },
  { key: 'myDocs', route: '/profile/my-documents' },
  { key: 'payments', route: '/payments' },
];

const SETTINGS: Array<{ key: string; route: string }> = [
  { key: 'notifications', route: '/notifications' },
  { key: 'language', route: '/(customer)/profile/language' },
  { key: 'security', route: '/(customer)/profile/security?role=farmer' },
  { key: 'darkMode', route: '/(customer)/profile/appearance' },
  { key: 'changePassword', route: '/profile/change-password' },
];

const SUPPORT: Array<{ key: string; route: string }> = [
  { key: 'complaints', route: '/complaints' },
  { key: 'helpCenter', route: '/complaints' },
  { key: 'reportBug', route: '/complaints' },
];

/** Badge label matching the farmer's verification status. */
function verificationLabel(status: Farmer['verificationStatus'], t: (e: { en: string; ur: string }) => string): string {
  if (status === 'APPROVED') return t(STR.verifiedFarmer);
  if (status === 'REJECTED') return t(STR.rejected);
  if (status === 'SUBMITTED' || status === 'PENDING') return t(STR.inReview);
  return t(STR.incomplete);
}

/** Short line explaining the current verification state. */
function verificationMessage(status: Farmer['verificationStatus'], t: (e: { en: string; ur: string }) => string): string {
  if (status === 'APPROVED') return t(STR.approvedMsg);
  if (status === 'REJECTED') return t(STR.rejectedMsg);
  if (status === 'SUBMITTED' || status === 'PENDING') return t(STR.pendingMsg);
  return t(STR.incompleteMsg);
}

/** Profile tab screen. */
export default function ProfileScreen() {
  const { colors: c, dark } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [farmer, setFarmer] = useState<Farmer | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  // Existing profile photo (if already uploaded as a document): show it.
  // listDocuments returns a storage path, not a URL, so only a http(s) path
  // is used as the displayed photo; anything else keeps the picker's '+' placeholder.
  // NOTE: getProfile() drops the backend's profile_photo_url (farmerService
  // mapProfile), so the documents list is the only read path available
  // without a service change (services are read-only in this redesign).
  const loadPhoto = useCallback(() => {
    listDocuments()
      .then((docs) => {
        const doc = docs.find((d) => d.kind === 'profile_photo');
        if (doc?.path && /^https?:\/\//.test(doc.path)) setPhotoUri(doc.path);
      })
      .catch(() => { /* photo is optional; picker placeholder stays */ });
  }, []);

  /** Upload the picked (already <=500 KB) photo through the existing
   *  documents endpoint (kind=profile_photo) — the proven save path in the
   *  base tree. No direct `farmer-photos` bucket call exists in the base
   *  code and no farmer photo-save API exists, so the endpoint is used
   *  instead of inventing a storage upload (see report). */
  const onPhotoPicked = useCallback(async (compressedLocalUri: string) => {
    setPhotoUri(compressedLocalUri);
    setPhotoError(null);
    try {
      const res = await uploadDocument('profile_photo', compressedLocalUri);
      if (res.path && /^https?:\/\//.test(res.path)) setPhotoUri(res.path);
      else {
        // Document path is a storage path, not a URL: re-read the
        // profile, whose profile_photo_url is the displayable URL.
        const f = await getProfile().catch(() => null);
        if (f?.profilePhotoUrl) setPhotoUri(f.profilePhotoUrl);
      }
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Photo upload failed. Please try again.');
    }
  }, []);

  /** Reload profile every time the tab regains focus (edits reflect instantly). */
  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    getProfile()
      .then((f) => { setFarmer(f); if (f.profilePhotoUrl) setPhotoUri(f.profilePhotoUrl); })
      .catch(() => setError('Profile could not be loaded. Please check your connection.'))
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!shouldRefetch('profile')) { setLoading(false); return; } // 30s cache: skip refetch spam
      let alive = true;
      setLoading(true);
      setError(null);
      getProfile()
        .then((f) => { if (alive) { setFarmer(f); if (f.profilePhotoUrl) setPhotoUri(f.profilePhotoUrl); } })
        .catch(() => { if (alive) setError('Profile could not be loaded. Please check your connection.'); })
        .finally(() => { if (alive) setLoading(false); });
      loadPhoto();
      return () => { alive = false; };
    }, [loadPhoto]),
  );

  /** Ask for confirmation, clear the session, return to login.
   * LOGOUT 2026-12-05 (mobile-issues fix): the old Alert.alert confirm
   * is a NO-OP on web (react-native-web implements Alert.alert as an
   * empty function), so tapping Log out did nothing at all. The confirm
   * is now the shared in-app ConfirmDialog (plain Modal, works on web
   * and native); the sign-out itself is unchanged. */
  const onLogout = () => setConfirmLogout(true);
  const doLogout = () => {
    setConfirmLogout(false);
    void (async () => {
      await signOutReal();
      router.replace('/(auth)/login');
    })();
  };

  const renderGroup = (
    title: string,
    items: Array<{ key: string; route: string }>,
    tint: string,
    hue: string,
    fg: string,
  ) => (
    <View key={title}>
      {/* Group label chip + card in the group's Google tint identity. */}
      <View style={[S.groupChip, { backgroundColor: tint, borderColor: hue }]}>
        <Text style={[S.groupTitle, { color: fg }]}>{title}</Text>
      </View>
      <Card style={[S.menuCard, { backgroundColor: tint, borderTopColor: hue, borderLeftWidth: 5, borderLeftColor: hue, borderWidth: 1.5 }]}>
        {items.map((item, i) => (
          <Pressable
            key={item.route + item.key}
            onPress={() => router.push(item.route as never)}
            style={[S.menuRow, i < items.length - 1 && S.menuDivider, dark && { borderBottomColor: c.border }]}
          >
            <View style={S.menuLeft}><FarmerIconDisc name={MENU_ICONS[item.key] ?? 'ellipse-outline'} size={40} /><Text style={S.menuLabel}>{t(STR[item.key as 'personal'])}</Text></View>
            <Text style={[S.chevron, { color: fg }]}>›</Text>
          </Pressable>
        ))}
      </Card>
    </View>
  );

  /** Loading state. */
  if (loading) {
    return (
      <Screen hideBack title={t(STR.profile)}>
        <View style={S.center}><ActivityIndicator size="large" color={c.success} /></View>
      </Screen>
    );
  }

  /** Error state with retry. */
  if (error || !farmer) {
    return (
      <Screen hideBack title={t(STR.profile)}>
        <ErrorRetry message={error ?? 'Something went wrong.'} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen hideBack title={t(STR.profile)} backgroundColor={dark ? c.background : undefined}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
          <FarmerBanner kind="farm" title={farmer.name} subtitle={verificationLabel(farmer.verificationStatus, t)} height={120} />
          {/* Identity header card */}
          <Card style={[S.headerCard, { backgroundColor: c.primaryDeep }]}>
            <View style={S.headerRow}>
              <ProfilePhotoPicker photoUri={photoUri} onPicked={onPhotoPicked} size={64} />
              <View style={S.headerInfo}>
                <Text style={S.name}>{farmer.name}</Text>
                <Text style={S.phone}>{farmer.phone}</Text>
              </View>
            </View>
            <View style={S.badgeRow}>
              <StatusBadge status={farmer.verificationStatus} label={verificationLabel(farmer.verificationStatus, t)} />
            </View>
          </Card>

          <ErrorPopup visible={!!photoError} message={photoError} onClose={() => setPhotoError(null)} />

          {/* Verification card tinted by status: green approved, red
              rejected, yellow in review, blue incomplete. */}
          <Card style={[S.verifyCard, {
            backgroundColor:
              farmer.verificationStatus === 'APPROVED' ? c.greenTint
              : farmer.verificationStatus === 'REJECTED' ? c.redTint
              : farmer.verificationStatus === 'SUBMITTED' || farmer.verificationStatus === 'PENDING' ? c.yellowTint
              : c.blueTint,
            borderLeftColor:
              farmer.verificationStatus === 'APPROVED' ? c.gGreen
              : farmer.verificationStatus === 'REJECTED' ? c.gRed
              : farmer.verificationStatus === 'SUBMITTED' || farmer.verificationStatus === 'PENDING' ? c.gYellow
              : c.gBlue,
          }]}>
            <Text style={[S.cardTitle, dark && { color: c.text }]}>{t(STR.verificationStatus)}</Text>
            <Text style={[S.cardMessage, dark && { color: c.textMuted }]}>{verificationMessage(farmer.verificationStatus, t)}</Text>
            <AppButton label={t(STR.viewVerification)} variant="outline" onPress={() => router.push({ pathname: '/verification', params: { status: farmer.verificationStatus } } as never)} />
          </Card>

          {renderGroup(t(STR.account), ACCOUNT, c.blueTint, c.gBlue, c.blueText)}
          {renderGroup(t(STR.settings), SETTINGS, c.greenTint, c.gGreen, c.greenText)}
          {renderGroup(t(STR.support), SUPPORT, c.yellowTint, c.gYellow, c.yellowText)}

          {/* Logout */}
          <View style={S.logoutWrap}>
            <AppButton label={t(STR.logout)} variant="danger" onPress={onLogout} />
          </View>
        </ScrollView>
        <ConfirmDialog
          visible={confirmLogout}
          title={t(STR.logout)}
          message={t(STR.logoutConfirm)}
          confirmLabel={t(STR.logout)}
          cancelLabel={t(STR.cancel)}
          onConfirm={doLogout}
          onCancel={() => setConfirmLogout(false)}
          destructive
        />
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  // FAB CLEARANCE 2026-12-05 (mobile-issues fix): the floating cow
  // button sits 80px above the bottom edge on tab screens (64px tab
  // bar + 16). With only 32px of bottom padding the Log out button
  // ended up underneath it when scrolled to the bottom. 112px keeps
  // Log out ~25px clear of the button's top edge.
  list: { paddingBottom: 20, gap: 16 }, // compact: no reserved blank band for floating chatbot button
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  headerCard: {},
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: c.blueTint,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: c.blueText, fontSize: 22, fontFamily: 'BricolageGrotesque_700Bold' },
  headerInfo: { flex: 1, gap: 4 },
  name: { fontSize: 22, color: c.white, fontFamily: 'BricolageGrotesque_600SemiBold' },
  phone: { fontSize: 14, color: c.white, fontFamily: 'BricolageGrotesque_400Regular' },
  badgeRow: { marginTop: 12, alignSelf: 'flex-start' },
  cardTitle: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
  cardMessage: { fontSize: 14, color: c.textMuted, marginTop: 6, marginBottom: 14, fontFamily: 'BricolageGrotesque_400Regular' },
  groupTitle: {
    fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold',
  },
  groupChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
    marginLeft: 4,
  },
  menuCard: {
    paddingVertical: 0, paddingHorizontal: 16,
    borderWidth: 1, borderColor: c.border,
    borderTopWidth: 3,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  verifyCard: {
    borderWidth: 1, borderColor: c.border,
    borderLeftWidth: 4,
    shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }, elevation: 1,
  },
  menuRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 0, paddingVertical: 16, minHeight: 56,
  },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: c.line },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  menuLabel: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_500Medium' },
  chevron: { fontSize: 24, fontFamily: 'BricolageGrotesque_400Regular' },
  logoutWrap: { width: '100%' },
  photoError: { fontSize: 13, color: c.redText, fontFamily: 'BricolageGrotesque_600SemiBold', textAlign: 'center' },
});
