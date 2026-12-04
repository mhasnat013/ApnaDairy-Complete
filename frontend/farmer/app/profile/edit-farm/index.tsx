// REDESIGN v4 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Edit farm details: farm name, village, city, animal count stepper.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { getProfile, updateFarm } from '../../../src/services/farmerService';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, so it cannot be used as text on the primary stepper button.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

// User-visible strings (English + Urdu) for this screen.
const STR = {
  farmDetails: { en: 'Farm Details', ur: 'فارم کی تفصیلات' },
  subtitle: { en: 'Update your farm information', ur: 'اپنے فارم کی معلومات اپ ڈیٹ کریں' },
  farmName: { en: 'Farm Name', ur: 'فارم کا نام' },
  village: { en: 'Village / Chak', ur: 'گاؤں / چک' },
  city: { en: 'City', ur: 'شہر' },
  numAnimals: { en: 'Number of Animals', ur: 'جانوروں کی تعداد' },
  save: { en: 'Save', ur: 'محفوظ کریں' },
  saved: { en: 'Saved successfully.', ur: 'کامیابی سے محفوظ ہو گیا۔' },
};


/** Edit farm details screen. */
export default function EditFarmScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [farmName, setFarmName] = useState<string>('');
  const [village, setVillage] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [animals, setAnimals] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<boolean>(false);

  /** Delayed-back timer: cleared on unmount so it never pops an unrelated screen. */
  const backTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (backTimer.current) clearTimeout(backTimer.current);
  }, []);

  /** Load current farm values into the form. */
  useEffect(() => {
    let alive = true;
    getProfile()
      .then((f) => { if (alive) { setFarmName(f.farmName); setVillage(f.village); setCity(f.city); setAnimals(f.animalCount); } })
      .catch(() => { if (alive) setError('Details could not be loaded.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  /** Stepper: keep count within 0..500. */
  const step = (d: number) => setAnimals((a) => Math.min(500, Math.max(0, a + d)));

  /** Validate then save. */
  const onSave = async () => {
    if (!farmName.trim()) { setError('Please enter the farm name.'); return; }
    setError(null);
    setSaving(true);
    try {
      await updateFarm({ farmName: farmName.trim(), village: village.trim(), city: city.trim(), animalCount: animals });
      setSaved(true);
      backTimer.current = setTimeout(() => router.back(), 900);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Screen title={t(STR.farmDetails)}><View style={S.center}><ActivityIndicator size="large" color={c.primary} /></View></Screen>;
  }

  return (
    <Screen title={t(STR.farmDetails)} subtitle={t(STR.subtitle)}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.list}>
        <Card style={S.card}>
          {/* Amber accent bar — the form card opens on the secondary colour. */}
          <View style={S.accentBar} />
          <View>
            <Text style={S.label}>{t(STR.farmName)}</Text>
            <TextInput
              style={S.input}
              value={farmName}
              onChangeText={setFarmName}
              placeholder="Ramzan Dairy Farm"
              placeholderTextColor={c.textMuted}
              autoCapitalize="words"
            />
          </View>
          <View>
            <Text style={S.label}>{t(STR.village)}</Text>
            <TextInput
              style={S.input}
              value={village}
              onChangeText={setVillage}
              placeholder="Chak 44"
              placeholderTextColor={c.textMuted}
            />
          </View>
          <View>
            <Text style={S.label}>{t(STR.city)}</Text>
            <TextInput
              style={S.input}
              value={city}
              onChangeText={setCity}
              placeholder="Sahiwal"
              placeholderTextColor={c.textMuted}
              autoCapitalize="words"
            />
          </View>
        </Card>

        <Card style={S.card}>
          <Text style={S.label}>{t(STR.numAnimals)}</Text>
          <View style={S.stepper}>
            <Pressable
              accessibilityLabel="Decrease animal count"
              style={S.stepBtn}
              onPress={() => step(-1)}
            >
              <Text style={S.stepText}>-</Text>
            </Pressable>
            <Text style={S.stepValue}>{animals}</Text>
            <Pressable
              accessibilityLabel="Increase animal count"
              style={S.stepBtn}
              onPress={() => step(1)}
            >
              <Text style={S.stepText}>+</Text>
            </Pressable>
          </View>
        </Card>

        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
        {saved ? <Text style={S.success}>{t(STR.saved)}</Text> : null}

        <AppButton label={t(STR.save)} onPress={onSave} loading={saving} />
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  list: { paddingBottom: 32, gap: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { gap: 16, borderWidth: 1, borderColor: c.border },
  accentBar: { backgroundColor: c.accent, borderRadius: 4, height: 8, width: 64 },
  label: { fontSize: 15, color: c.text, marginBottom: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  input: {
    backgroundColor: c.surfaceAlt,
    borderRadius: 20,
    paddingHorizontal: 16,
    height: 60,
    fontSize: 17,
    color: c.text,
    borderWidth: 1,
    borderColor: c.line,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 8,
    backgroundColor: c.background,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.line,
  },
  stepBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: WHITE, fontSize: 30, fontFamily: 'BricolageGrotesque_700Bold', lineHeight: 34 },
  stepValue: { fontSize: 30, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', minWidth: 64, textAlign: 'center' },
  error: { color: c.danger, fontSize: 14, textAlign: 'center', fontFamily: 'BricolageGrotesque_400Regular' },
  success: { color: c.success, fontSize: 14, textAlign: 'center', fontFamily: 'BricolageGrotesque_600SemiBold' },
});
