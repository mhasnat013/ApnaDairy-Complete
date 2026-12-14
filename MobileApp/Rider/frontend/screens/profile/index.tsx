// Rider Profile — view/edit contact + bike details, language, dark mode, logout.
// v4 §6 profile-spacing/colouring fix lives in the shared profile worker;
// this page already uses bordered surface cards (no white-on-white boxes).
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AppButton } from '@shared/components/common/AppButton';
import {
  getRiderMe,
  listRiderDocuments,
  isPakistaniMobile,
  saveRiderProfile,
  type RiderProfile,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';
import { RiderScreen, RiderHero } from '@rider/components/RiderChrome';

const STR = {
  title: { en: 'Profile', ur: 'پروفائل' },
  contact: { en: 'Contact', ur: 'رابطہ' },
  whatsapp: { en: 'WhatsApp number', ur: 'واٹس ایپ نمبر' },
  phone: { en: 'Phone number', ur: 'فون نمبر' },
  bike: { en: 'Bike', ur: 'بائیک' },
  bikeModel: { en: 'Bike model', ur: 'بائیک کا ماڈل' },
  bikePlate: { en: 'Bike number plate', ur: 'بائیک کی نمبر پلیٹ' },
  city: { en: 'City', ur: 'شہر' },
  save: { en: 'Save changes', ur: 'تبدیلیاں محفوظ کریں' },
  saved: { en: 'Profile saved.', ur: 'پروفائل محفوظ ہو گیا۔' },
  documents: { en: 'My documents', ur: 'میرے دستاویزات' },
  verification: { en: 'Verification status', ur: 'تصدیق کی حالت' },
  language: { en: 'Language', ur: 'زبان' },
  english: { en: 'English', ur: 'انگریزی' },
  urdu: { en: 'Urdu', ur: 'اردو' },
  darkMode: { en: 'Dark mode', ur: 'ڈارک موڈ' },
  on: { en: 'On', ur: 'آن' },
  off: { en: 'Off', ur: 'آف' },
  logout: { en: 'Logout', ur: 'لاگ آؤٹ' },
  invalidNumber: { en: 'Enter a valid number (03XXXXXXXXX).', ur: 'درست نمبر درج کریں (03XXXXXXXXX)۔' },
  failedLoad: { en: 'Profile could not be loaded.', ur: 'پروفائل لوڈ نہیں ہو سکا۔' },
  rating: { en: 'Rating', ur: 'درجہ بندی' },
  noRating: { en: 'No rating yet', ur: 'ابھی کوئی درجہ بندی نہیں' },
  verified: { en: 'Verified', ur: 'تصدیق شدہ' },
  pending: { en: 'Pending', ur: 'زیر التوا' },
  uploaded: { en: 'uploaded', ur: 'اپ لوڈ' },
};

export default function RiderProfileScreen(): React.JSX.Element {
  const { colors: c, dark, toggleDark } = useTheme();
  const { t, lang, setLang } = useLanguage();
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [whatsapp, setWhatsapp] = useState('');
  const [phone, setPhone] = useState('');
  const [bikeModel, setBikeModel] = useState('');
  const [bikePlate, setBikePlate] = useState('');
  const [city, setCity] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [docsCount, setDocsCount] = useState<number | null>(null);

  useEffect(() => {
    getRiderMe()
      .then((me) => {
        setProfile(me.rider_profile);
        setWhatsapp(me.rider_profile?.whatsapp_number ?? '');
        setPhone(me.rider_profile?.phone ?? '');
        setBikeModel(me.rider_profile?.bike_model ?? '');
        setBikePlate(me.rider_profile?.bike_plate ?? '');
        setCity(me.rider_profile?.city ?? '');
      })
      .catch((e) => setError(e instanceof Error ? e.message : t(STR.failedLoad)))
      .finally(() => setLoading(false));
    listRiderDocuments()
      .then((docs) => setDocsCount(docs.filter((d) => d.path).length))
      .catch(() => setDocsCount(null));
  }, [t]);

  const save = useCallback(async () => {
    if ((whatsapp && !isPakistaniMobile(whatsapp)) || (phone && !isPakistaniMobile(phone))) {
      setError(t(STR.invalidNumber));
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await saveRiderProfile({
        whatsapp_number: whatsapp.trim() || undefined,
        phone: phone.trim() || undefined,
        bike_model: bikeModel.trim() || undefined,
        bike_plate: bikePlate.trim() || undefined,
        city: city.trim() || undefined,
      });
      setNotice(t(STR.saved));
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setSaving(false);
    }
  }, [whatsapp, phone, bikeModel, bikePlate, city, t]);

  const logout = useCallback(async () => {
    await clearSession();
    router.replace('/(auth)/login');
  }, []);

  const inputStyle = {
    backgroundColor: c.input,
    borderColor: c.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 56,
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  const row = (label: string, value: string, tint: string, onPress: () => void) => (
    <TouchableOpacity
      onPress={onPress}
      style={{
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        // Google theme: section rows rotate the four tints.
        backgroundColor: tint, borderColor: c.border, borderWidth: 1,
        borderRadius: 20, padding: 16, marginTop: 12,
      }}
    >
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>{label}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.textMuted }}>{value} ›</Text>
    </TouchableOpacity>
  );

  // FAB CLEARANCE 2026-12-05 (mobile-issues fix): the floating cow
  // button sits 80px above the bottom edge on tab screens (64px tab
  // bar + 16). With only 32px of bottom padding the Logout button ended
  // up underneath it when scrolled to the bottom. 112px keeps Logout
  // 24px clear of the button's top edge.
  return (
    <RiderScreen title={t(STR.title)}>
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ paddingBottom: 112 }}>
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <RiderHero
        uri={(profile as any)?.photo_url ?? (profile as any)?.avatar_url}
        heading={profile?.full_name?.trim() ? profile.full_name : t(STR.title)}
        sub={[profile?.city, profile?.bike_model, profile?.bike_plate].filter(Boolean).join(' · ') || undefined}
        height={150}
      />
      {notice ? (
        <View style={{ backgroundColor: c.greenTint, borderRadius: 12, padding: 12, marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.greenText }}>{notice}</Text>
        </View>
      ) : null}

      <View style={{ alignSelf: 'flex-start', backgroundColor: c.blueTint, borderWidth: 1, borderColor: c.gBlue, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 20 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.blueText }}>{t(STR.contact)}</Text>
      </View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.whatsapp)}</Text>
      <TextInput value={whatsapp} onChangeText={setWhatsapp} placeholder="03XXXXXXXXX" placeholderTextColor={c.textMuted} keyboardType="phone-pad" style={inputStyle} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.phone)}</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="03XXXXXXXXX" placeholderTextColor={c.textMuted} keyboardType="phone-pad" style={inputStyle} />

      <View style={{ alignSelf: 'flex-start', backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.gYellow, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 20 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.yellowText }}>{t(STR.bike)}</Text>
      </View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.bikeModel)}</Text>
      <TextInput value={bikeModel} onChangeText={setBikeModel} placeholder={t(STR.bikeModel)} placeholderTextColor={c.textMuted} style={inputStyle} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.bikePlate)}</Text>
      <TextInput value={bikePlate} onChangeText={setBikePlate} placeholder={t(STR.bikePlate)} placeholderTextColor={c.textMuted} autoCapitalize="characters" style={inputStyle} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.city)}</Text>
      <TextInput value={city} onChangeText={setCity} placeholder={t(STR.city)} placeholderTextColor={c.textMuted} style={inputStyle} />

      <View style={{ marginTop: 20 }}>
        <AppButton label={t(STR.save)} onPress={() => void save()} loading={saving} />
      </View>

      {row(
        t(STR.rating),
        typeof profile?.rating === 'number' && profile.rating > 0
          ? `★ ${Math.min(5, profile.rating).toFixed(2)}${profile.rating_count ? ` (${profile.rating_count})` : ''}`
          : `— · ${t(STR.noRating)}`,
        c.yellowTint,
        () => router.push('/(rider)/performance'),
      )}
      {row(t(STR.documents), docsCount != null ? `${docsCount}/7 ${t(STR.uploaded)}` : '', c.blueTint, () => router.push('/(rider)/profile/documents'))}
      {row(t(STR.verification), profile?.verification_status === 'approved' ? t(STR.verified) : t(STR.pending), c.greenTint, () => router.push('/(rider)/profile/verification'))}
      {row(t(STR.language), lang === 'ur' ? t(STR.urdu) : t(STR.english), c.yellowTint, () => setLang(lang === 'ur' ? 'en' : 'ur'))}
      {row(t(STR.darkMode), dark ? t(STR.on) : t(STR.off), c.redTint, () => toggleDark())}

      <View style={{ marginTop: 24 }}>
        <AppButton label={t(STR.logout)} variant="danger" onPress={() => void logout()} />
      </View>
    </ScrollView>
    </RiderScreen>
  );
}
