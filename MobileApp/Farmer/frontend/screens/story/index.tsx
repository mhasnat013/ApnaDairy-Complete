// Farmer story / onboarding slides (2026-12-14, screenshot standard):
// forest header (bottle logo + ApnaDairy + amber Farmer pill), big male
// farmer picture, info-card overlay, bold title, subtitle, milk picture,
// progress dots, amber Next. Slides: welcome, sell milk, IoT test,
// get paid. EN+UR, theme tokens (dark-mode safe), safe area.
// NOTE: the live story flow currently renders from shared welcome
// (frontend/shared/screens/welcome/index.tsx, farmer slides there);
// this Farmer-owned screen is ready to wire as a route re-export in
// frontend/app (outside Farmer scope) — see handoff report.
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppImage } from '@shared/components/common/AppImage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Logo } from '@shared/components/common/Logo';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ZigzagDivider } from '@shared/components/common/ZigzagDivider';
import { GoldenSilkWaves } from '@shared/components/common/GoldenSilkWaves';

const ART = [
  require('../../../../frontend/assets/splash-farmer-1.png'),
  require('../../../../frontend/assets/splash-farmer-2.png'),
  require('../../../../frontend/assets/splash-farmer-3.png'),
  require('../../../../frontend/assets/splash-farmer-4.png'),
];
// Side product picture rotates per slide (no repeated milk photo).
const MILK_PAIRS = [
  require('../../../../frontend/assets/products/cow-milk.png'),
  require('../../../../frontend/assets/products/lassi.png'),
  require('../../../../frontend/assets/products/mixed-milk.png'),
  require('../../../../frontend/assets/products/buffalo-milk.png'),
];

const STR = {
  farmer: { en: 'Farmer', ur: 'کسان' },
  next: { en: 'Next', ur: 'آگے' },
  start: { en: 'Get started', ur: 'شروع کریں' },
  skip: { en: 'Skip', ur: 'چھوڑیں' },
};

type Entry = { en: string; ur: string };
const SLIDES: Array<{ title: Entry; body: Entry; cardTitle: Entry; rows: Entry[] }> = [
  {
    title: { en: 'Welcome to ApnaDairy Farmer', ur: 'اپنا ڈیری کسان میں خوش آمدید' },
    body: { en: 'Sell your fresh milk daily to your area manager, at a fair price.', ur: 'اپنا تازہ دودھ روزانہ اپنے ایریا مینیجر کو مناسب قیمت پر بیچیں۔' },
    cardTitle: { en: 'Your farm, your income', ur: 'آپ کا فارم، آپ کی آمدنی' },
    rows: [
      { en: 'Daily milk sale', ur: 'روزانہ دودھ کی فروخت' },
      { en: 'One registered manager', ur: 'ایک رجسٹرڈ مینیجر' },
      { en: 'Verified farmer profile', ur: 'تصدیق شدہ کسان پروفائل' },
    ],
  },
  {
    title: { en: 'Sell Milk Every Day', ur: 'ہر روز دودھ بیچیں' },
    body: { en: 'Take your milk to your manager. Every sale is recorded in the app.', ur: 'اپنا دودھ مینیجر کے پاس لے جائیں۔ ہر فروخت ایپ میں درج ہوتی ہے۔' },
    cardTitle: { en: 'Daily sale record', ur: 'روزانہ فروخت کا ریکارڈ' },
    rows: [
      { en: 'Litres recorded', ur: 'لیٹر درج ہوتے ہیں' },
      { en: 'Price offer in the app', ur: 'ایپ میں قیمت کی آفر' },
      { en: 'Accept or refuse', ur: 'قبول کریں یا مسترد کریں' },
    ],
  },
  {
    title: { en: 'IoT Tested, Fair Price', ur: 'IoT جانچ، مناسب قیمت' },
    body: { en: 'Your milk is tested for quality, so good milk earns a better price.', ur: 'آپ کے دودھ کے معیار کی جانچ ہوتی ہے، تاکہ اچھے دودھ کی بہتر قیمت ملے۔' },
    cardTitle: { en: 'Milk quality test', ur: 'دودھ کے معیار کی جانچ' },
    rows: [
      { en: 'Temperature checked', ur: 'درجہ حرارت جانچا جاتا ہے' },
      { en: 'Freshness score', ur: 'تازگی کا اسکور' },
      { en: 'Price by quality', ur: 'معیار کے مطابق قیمت' },
    ],
  },
  {
    title: { en: 'Get Paid, Track Earnings', ur: 'ادائیگی حاصل کریں، آمدنی دیکھیں' },
    body: { en: 'See every payment and your total earnings, any time.', ur: 'ہر ادائیگی اور اپنی کل آمدنی کسی بھی وقت دیکھیں۔' },
    cardTitle: { en: 'My payments', ur: 'میری ادائیگیاں' },
    rows: [
      { en: 'Payment history', ur: 'ادائیگی کی تاریخ' },
      { en: 'Pending amount shown', ur: 'زیر التوا رقم نظر آتی ہے' },
      { en: 'Receipt for every sale', ur: 'ہر فروخت کی رسید' },
    ],
  },
];

export default function FarmerStoryScreen({ onDone }: { onDone?: () => void }) {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const router = useRouter();
  const [i, setI] = useState(0);
  const slide = SLIDES[i];
  const last = i === SLIDES.length - 1;
  const finish = () => (onDone ? onDone() : router.replace('/onboarding/personal' as never));
  const S = makeStyles(c);
  return (
    <SafeAreaView style={S.safe}>
      {/* Forest header: logo + ApnaDairy | amber Farmer pill */}
      <View style={[S.header, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
        <Logo size={46} />
        <Text style={S.brand}>Apna<Text style={{ color: c.secondary }}>Dairy</Text></Text>
        <View style={S.pill}>
          <Ionicons name="leaf" size={16} color={c.primaryDeep} />
          <Text style={S.pillText}>{t(STR.farmer)}</Text>
        </View>
        <Pressable onPress={finish} hitSlop={8} accessibilityRole="button" style={S.skip}>
          <Text style={S.skipText}>{t(STR.skip)}</Text>
        </Pressable>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={S.body}>
        {/* Big picture + info card overlay + gloss + dots */}
        <View style={S.pictureWrap}>
          <AppImage source={ART[i]} style={S.picture} resizeMode="cover" accessibilityLabel={t(slide.title)} />
          <View style={[S.gloss, { backgroundColor: c.gloss }]} />
          <View style={[S.dotsTop, { backgroundColor: c.primaryDeep }]}>
            {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => (
              <View key={d} style={[S.dotTop, { backgroundColor: d }]} />
            ))}
          </View>
          <View style={S.infoCard}>
            <Text style={S.infoTitle}>{t(slide.cardTitle)}</Text>
            {slide.rows.map((r) => (
              <View key={r.en} style={[S.infoRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
                <Ionicons name="checkmark-circle" size={20} color={c.success} />
                <Text style={S.infoText}>{t(r)}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Zigzag/wave divider into the deep-forest text panel
            (screenshot standard; white/chatTint on splashGreen). */}
        <View style={S.panel}>
        <GoldenSilkWaves />
        <View style={S.zigzag}>
          <ZigzagDivider color={c.background} accent={c.secondary} />
        </View>
        {/* Title + subtitle + milk picture */}
        <View style={[S.textRow, { flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <View style={{ flex: 1 }}>
            <Text style={[S.title, { textAlign: isRTL ? 'right' : 'left' }]}>{t(slide.title)}</Text>
            <Text style={[S.subtitle, { textAlign: isRTL ? 'right' : 'left' }]}>{t(slide.body)}</Text>
          </View>
          <AppImage source={MILK_PAIRS[i % MILK_PAIRS.length]} style={S.milk} resizeMode="contain" accessibilityLabel="Milk" />
        </View>

        {/* Progress dots */}
        <View style={S.dots}>
          {SLIDES.map((_, d) => (
            <View key={d} style={[S.dot, { backgroundColor: d === i ? c.secondary : c.border }]} />
          ))}
        </View>

        {/* Amber Next */}
        <Pressable
          onPress={() => (last ? finish() : setI(i + 1))}
          accessibilityRole="button"
          style={({ pressed }) => [S.next, pressed && { opacity: 0.85 }]}
        >
          <Text style={S.nextText}>{last ? t(STR.start) : t(STR.next)}</Text>
        </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: c.background },
  header: {
    alignItems: 'center', gap: 10, backgroundColor: c.primaryDeep,
    paddingHorizontal: 16, paddingVertical: 10,
    borderBottomWidth: 3, borderBottomColor: c.secondary,
  },
  brand: { fontSize: 22, color: c.white, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.secondary,
    borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7,
  },
  pillText: { fontSize: 15, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' },
  skip: { marginLeft: 'auto', padding: 8 },
  skipText: { fontSize: 15, color: c.chatTint, fontFamily: 'BricolageGrotesque_600SemiBold' },
  body: { paddingBottom: 32 },
  pictureWrap: {
    overflow: 'hidden',
    backgroundColor: c.surfaceAlt,
  },
  panel: { backgroundColor: c.background, paddingHorizontal: 20, paddingBottom: 8, overflow: 'hidden' },
  zigzag: { marginTop: -18, marginHorizontal: -20 },
  // Square (1600x1600) art shown FULL: contain + matching aspect, never cropped.
  picture: { width: '100%', aspectRatio: 1.15 },
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '40%', borderBottomLeftRadius: 80, borderBottomRightRadius: 80 },
  // Badge dots sit INSIDE the picture, top-left on a forest pill —
  // never clipped by the rounded top-right corner, readable on any art.
  dotsTop: {
    position: 'absolute', top: 12, left: 12, flexDirection: 'row', gap: 5,
    borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6,
  },
  dotTop: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: c.white },
  infoCard: {
    position: 'absolute', right: 14, bottom: 14, maxWidth: '68%',
    backgroundColor: c.card, borderRadius: 18, borderWidth: 1, borderColor: c.border,
    paddingHorizontal: 16, paddingVertical: 14, gap: 8,
    shadowColor: c.primaryDeep, shadowOpacity: 0.2, shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }, elevation: 5,
  },
  infoTitle: { fontSize: 17, color: c.text, fontFamily: 'BricolageGrotesque_800ExtraBold', marginBottom: 2 },
  infoRow: { alignItems: 'center', gap: 8 },
  infoText: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold', flexShrink: 1 },
  textRow: { alignItems: 'center', gap: 14, marginTop: 16 },
  title: { fontSize: 30, color: c.text, fontFamily: 'BricolageGrotesque_800ExtraBold', lineHeight: 36 },
  subtitle: { fontSize: 16, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 24, marginTop: 8 },
  // 1920x1280 (3:2) milk picture shown full, not side-cropped.
  milk: { width: 96, height: 64, borderRadius: 18, borderWidth: 2, borderColor: c.secondary, backgroundColor: c.surfaceAlt },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginVertical: 22 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  next: {
    backgroundColor: c.secondary, borderRadius: 18, minHeight: 60, borderWidth: 1.5, borderColor: c.gYellow, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
    shadowColor: c.primaryDeep, shadowOpacity: 0.18, shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  nextText: { fontSize: 19, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_800ExtraBold' },
});
