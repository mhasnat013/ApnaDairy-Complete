// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// Welcome — 3-step onboarding shown once after the native splash, before auth.
// Single screen with an internal pager: dots indicator, "Skip" top-right and a
// primary AppButton ("Next" on steps 1-2, "Get started" on step 3). Illustrations
// are pure View styling around the square brand mark (IconMark) — no external images.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { AppButton } from '../../src/components/common/AppButton';
import { IconMark } from '../../src/components/common/IconMark';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  skip: { en: 'Skip', ur: 'چھوڑیں' },
  next: { en: 'Next', ur: 'اگلا' },
  getStarted: { en: 'Get started', ur: 'شروع کریں' },
  step1H: { en: 'Sell your milk daily', ur: 'اپنا دودھ روزانہ بیچیں' },
  step1B: { en: 'Choose your area manager once, then sell your milk to them every day with one tap.', ur: 'ایک بار اپنا ایریا مینیجر منتخب کریں، پھر روزانہ ایک تھپتھپاہٹ سے اسے اپنا دودھ بیچیں۔' },
  step2H: { en: 'AI-tested quality, fair price', ur: 'اے آئی سے جانچا گیا معیار، منصفانہ قیمت' },
  step2B: { en: 'Your manager tests your milk with the IoT device. The AI freshness score and the AI price are shown to both of you.', ur: 'آپ کا مینیجر آپ کے دودھ کی جانچ آئی او ٹی ڈیوائس سے کرتا ہے۔ اے آئی تازگی اسکور اور اے آئی قیمت آپ دونوں کو دکھائی جاتی ہے۔' },
  step3H: { en: 'Get paid, track everything', ur: 'ادائیگی پائیں، سب کچھ دیکھیں' },
  step3B: { en: 'See every payment, your milk history and notifications in one simple place.', ur: 'ہر ادائیگی، اپنے دودھ کی تاریخ اور اطلاعات ایک ہی سادہ جگہ پر دیکھیں۔' },
};


// Lazy require follows src/api/client.ts: the SecureStore native module throws
// on web, so it is loaded lazily and localStorage is used there instead.
declare const require: { (id: string): any } | undefined;

const SEEN_KEY = 'ad_welcome_seen';

// Step copy lives in STR (translated at render); the array is built inside
// the component so t() is available.
const STEP_KEYS = [
  { headline: 'step1H', body: 'step1B' },
  { headline: 'step2H', body: 'step2B' },
  { headline: 'step3H', body: 'step3B' },
] as const;

async function markWelcomeSeen(): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(SEEN_KEY, '1');
      return;
    }
    if (typeof require !== 'undefined') {
      const secureStore = require('expo-secure-store');
      await secureStore.setItemAsync(SEEN_KEY, '1');
    }
  } catch {
    // Storage unavailable — the user still moves on to login.
  }
}

/** Step 1 illustration: square brand mark inside layered cream/amber circles.
 *  The mark is 112 px so it fits inside the 168 px inner circle
 *  (inscribed square of a 168 px circle is ~119 px). */
function StepOneArt() {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.artWrap}>
      <View style={S.outerCircle}>
        <View style={S.innerCircle}>
          <IconMark size={112} />
        </View>
      </View>
    </View>
  );
}

/** Step 2 illustration: square brand mark with a freshness-score badge ("95%"). */
function StepTwoArt() {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.artWrap}>
      <View style={S.outerCircle}>
        <IconMark size={140} />
      </View>
      <View style={S.badge}>
        <Text style={S.badgeText}>95%</Text>
      </View>
    </View>
  );
}

/** Step 3 illustration: square brand mark over two offset rounded card rectangles. */
function StepThreeArt() {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.artWrap}>
      <View style={S.cardBack} />
      <View style={S.cardFront}>
        <IconMark size={96} />
      </View>
    </View>
  );
}

export default function Welcome() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const STEPS = STEP_KEYS.map((s) => ({
    headline: t(STR[s.headline as 'step1H']),
    body: t(STR[s.body as 'step1B']),
  }));
  const last = index === STEPS.length - 1;

  // Logo entrance: the brand mark fades + grows in on every welcome step.
  const artAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    artAnim.setValue(0);
    Animated.timing(artAnim, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, [index, artAnim]);

  async function finish() {
    await markWelcomeSeen();
    router.replace('/(auth)/login');
  }

  return (
    <View style={S.root}>
      <View style={S.topRow}>
        <View style={S.spacer} />
        <Pressable
          onPress={finish}
          accessibilityRole="button"
          accessibilityLabel="Skip welcome"
          hitSlop={16}
          style={S.skipButton}
        >
          <Text style={S.skipText}>{t(STR.skip)}</Text>
        </Pressable>
      </View>

      <View style={S.content}>
        <Animated.View
          style={{
            opacity: artAnim,
            transform: [
              {
                scale: artAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.85, 1],
                }),
              },
            ],
          }}
        >
          {index === 0 && <StepOneArt />}
          {index === 1 && <StepTwoArt />}
          {index === 2 && <StepThreeArt />}
        </Animated.View>
        <Text style={S.headline}>{STEPS[index].headline}</Text>
        <Text style={S.body}>{STEPS[index].body}</Text>

        <View style={S.dots}>
          {STEPS.map((_, i) => (
            <View key={i} style={[S.dot, i === index ? S.dotActive : S.dotIdle]} />
          ))}
        </View>
      </View>

      <View style={S.cta}>
        <AppButton
          label={last ? 'Get started' : 'Next'}
          onPress={() => (last ? finish() : setIndex(index + 1))}
        />
      </View>
    </View>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingTop: 52, paddingHorizontal: 20 },
  spacer: { flex: 1 },
  skipButton: { paddingVertical: 12, paddingHorizontal: 16 },
  skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: c.primary },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  headline: {
    fontSize: 28,
    fontFamily: 'BricolageGrotesque_700Bold',
    color: c.text,
    textAlign: 'center',
    marginTop: 40,
  },
  body: {
    fontSize: 16,
    fontFamily: 'BricolageGrotesque_400Regular',
    color: c.textMuted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 24,
  },
  dots: { flexDirection: 'row', alignItems: 'center', marginTop: 28 },
  dot: { height: 10, borderRadius: 5, marginHorizontal: 5 },
  dotActive: { width: 32, backgroundColor: c.primary },
  dotIdle: { width: 10, backgroundColor: c.line },
  cta: { paddingHorizontal: 24, paddingBottom: 44 },
  // Illustrations
  artWrap: { width: 232, height: 232, alignItems: 'center', justifyContent: 'center' },
  outerCircle: {
    width: 232,
    height: 232,
    borderRadius: 116,
    backgroundColor: c.amberTint,
    borderWidth: 3,
    borderColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerCircle: {
    width: 168,
    height: 168,
    borderRadius: 84,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    right: 12,
    bottom: 16,
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: c.surface,
    borderWidth: 3,
    borderColor: c.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 24, fontFamily: 'BricolageGrotesque_700Bold', color: c.primary },
  cardBack: {
    position: 'absolute',
    width: 190,
    height: 130,
    borderRadius: 18,
    backgroundColor: c.accent,
    transform: [{ rotate: '-8deg' }],
  },
  cardFront: {
    position: 'absolute',
    width: 190,
    height: 130,
    borderRadius: 18,
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: c.line,
    transform: [{ rotate: '6deg' }],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
