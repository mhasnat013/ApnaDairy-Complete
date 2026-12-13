// Rider Profile — view/edit contact + bike details, language, dark mode, logout.
// v4 §6 profile-spacing/colouring fix lives in the shared profile worker;
// this page already uses bordered surface cards (no white-on-white boxes).
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { AppButton } from '../../../src/components/common/AppButton';
import {
  getRiderMe,
  isPakistaniMobile,
  saveRiderProfile,
  type RiderProfile,
} from '../../../src/services/riderService';
import { clearSession } from '../../../src/api/client';
import { Logo } from '../../../src/components/common/Logo';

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
    backgroundColor: c.surfaceAlt,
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
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  const row = (label: string, value: string, onPress: () => void) => (
    <TouchableOpacity
      onPress={onPress}
      style={{
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        // SECTION ROWS 2026-12-05 (mobile-issues fix): c.surface is pure
        // white in light mode, so the rows read as white cards. c.band
        // is the amber-sand section band (#f1e3b8, dark text 12.8:1) in
        // light mode and lighter deep green in dark mode (white 8.6:1).
        backgroundColor: c.band, borderColor: c.border, borderWidth: 1,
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
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentContainerStyle={{ padding: 16, paddingBottom: 112 }}>
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {/* Deep-green identity band: white title + pale-green name on primaryDeep. */}
      <View style={{ backgroundColor: c.primaryDeep, borderRadius: 20, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo size={44} />
        <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.white }}>{t(STR.title)}</Text>
        {profile?.full_name ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.chatTint, marginTop: 4 }}>
            {profile.full_name}
          </Text>
        ) : null}
        </View>
      </View>
      {notice ? (
        <View style={{ backgroundColor: c.accentTint, borderRadius: 12, padding: 12, marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.accentText }}>{notice}</Text>
        </View>
      ) : null}

      <View style={{ alignSelf: 'flex-start', backgroundColor: c.amberTint, borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 20 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.accentText }}>{t(STR.contact)}</Text>
      </View>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.whatsapp)}</Text>
      <TextInput value={whatsapp} onChangeText={setWhatsapp} placeholder="03XXXXXXXXX" placeholderTextColor={c.textMuted} keyboardType="phone-pad" style={inputStyle} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 12, marginBottom: 8 }}>{t(STR.phone)}</Text>
      <TextInput value={phone} onChangeText={setPhone} placeholder="03XXXXXXXXX" placeholderTextColor={c.textMuted} keyboardType="phone-pad" style={inputStyle} />

      <View style={{ alignSelf: 'flex-start', backgroundColor: c.amberTint, borderWidth: 1, borderColor: c.accent, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 20 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.accentText }}>{t(STR.bike)}</Text>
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

      {row(t(STR.documents), '', () => router.push('/(rider)/profile/documents'))}
      {row(t(STR.verification), '', () => router.push('/(rider)/profile/verification'))}
      {row(t(STR.language), lang === 'ur' ? t(STR.urdu) : t(STR.english), () => setLang(lang === 'ur' ? 'en' : 'ur'))}
      {row(t(STR.darkMode), dark ? t(STR.on) : t(STR.off), () => toggleDark())}

      <View style={{ marginTop: 24 }}>
        <AppButton label={t(STR.logout)} variant="danger" onPress={() => void logout()} />
      </View>
    </ScrollView>
  );
}
