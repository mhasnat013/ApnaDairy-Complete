// Shared story screen — v1.0.8: rounded forest header (bottle logo +
// bubble-style ApnaDairy + tagline EN/UR + gloss dots + amber role
// pill + Skip), FULL bundled male-only picture (square artwork shown
// whole with contain — never cropped), info badge strip BELOW the
// picture (moved down from the old top-right overlay), copy area
// (title + subtitle + milk bottle/bowl pictures, contain), coloured
// dots, amber Next. Same layout for customer/farmer/rider stories;
// role pill + badge rows come from the caller (EN/UR strings there).
// Dark mode: layered-forest palette tokens + rotating fun card
// colours for badge chips/role discs; header and amber CTA stay
// brand-fixed. CTA label is DARK (primaryDeep on amber).
import React, { useEffect, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { BubbleWordmark, GlossDots, TAGLINE } from '@shared/components/BubbleWordmark';
import { ZigzagDivider } from '@shared/components/common/ZigzagDivider';
import { FadeSlideIn } from '@shared/components/common/Animated';
import { GoldenSilkWaves } from '@shared/components/common/GoldenSilkWaves';

const BOTTLE = require('../../assets/boot-bottle.png');
// Side product pair rotates per story slide (variety fix: the same
// milk bottle + yogurt bowl repeated on every story screen).
const MILK_PAIRS = [
  [require('../../assets/products/cow-milk.png'), require('../../assets/products/yogurt.png')],
  [require('../../assets/products/lassi.png'), require('../../assets/products/cream.png')],
  [require('../../assets/products/mixed-milk.png'), require('../../assets/products/butter.png')],
  [require('../../assets/products/buffalo-milk.png'), require('../../assets/products/cheese.png')],
  [require('../../assets/products/desi-ghee.png'), require('../../assets/products/yogurt.png')],
] as const;

export type SplashArtKey =
  | 'welcome'
  | 'cow'
  | 'customer-1' | 'customer-2' | 'customer-3' | 'customer-4'
  | 'farmer-1' | 'farmer-2' | 'farmer-3' | 'farmer-4'
  | 'rider-welcome' | 'rider-verify' | 'rider-earn' | 'rider-chat';

// Static requires (Metro needs literal paths — no dynamic require).
const ART: Record<string, number> = {
  welcome: require('../../assets/welcome-farm.png'),
  cow: require('../../assets/splash-cow.png'),
  'customer-1': require('../../assets/splash-customer-1.png'),
  'customer-2': require('../../assets/splash-customer-2.png'),
  'customer-3': require('../../assets/splash-customer-3.png'),
  'customer-4': require('../../assets/splash-customer-4.png'),
  'farmer-1': require('../../assets/splash-farmer-1.png'),
  'farmer-2': require('../../assets/splash-farmer-2.png'),
  'farmer-3': require('../../assets/splash-farmer-3.png'),
  'farmer-4': require('../../assets/splash-farmer-4.png'),
  'rider-welcome': require('../../assets/splash-rider-welcome.png'),
  'rider-verify': require('../../assets/splash-rider-verify.png'),
  'rider-earn': require('../../assets/splash-rider-earn.png'),
  'rider-chat': require('../../assets/splash-rider-chat.png'),
};

/** Preload a splash image so the next screen never shows blank. */
export function prefetchSplashArt(art: SplashArtKey) {
  try {
    const src = Image.resolveAssetSource(ART[art] ?? ART.cow);
    if (src?.uri) Image.prefetch(src.uri).catch(() => undefined);
  } catch {
    // Never break the splash flow over a preload.
  }
}

export interface SplashRoleOption {
  role: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  name: string;
  desc: string;
  onPick: () => void;
}

export interface SplashScreenProps {
  headline: string;
  body: string;
  buttonLabel?: string;
  onButton?: () => void;
  roleOptionsLabel?: string;
  roleOptions?: SplashRoleOption[];
  art?: SplashArtKey;
  artLabel?: string;
  /** Role name shown in the amber header pill (e.g. Customer). */
  eyebrow?: string;
  roleIcon?: React.ComponentProps<typeof Ionicons>['name'];
  /** Cream info card overlaid on the picture (title + check rows). */
  infoTitle?: string;
  infoRows?: string[];
  chips?: string[];
  dotIndex?: number;
  dotTotal?: number;
  skipLabel?: string;
  onSkip?: () => void;
  loginLabel?: string;
  loginPrompt?: string;
  onLogin?: () => void;
}

export function SplashScreen({
  headline, body, buttonLabel, onButton, roleOptionsLabel, roleOptions,
  art = 'cow', artLabel, eyebrow, roleIcon = 'basket', infoTitle, infoRows,
  chips, dotIndex, dotTotal, skipLabel, onSkip, loginLabel, loginPrompt, onLogin,
}: SplashScreenProps): React.JSX.Element {
  const { colors: c, cardColours } = useTheme();
  const { isRTL } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height, insets.top, insets.bottom, isRTL);
  const [artFailed, setArtFailed] = useState(false);
  const shownArt: SplashArtKey = artFailed ? 'cow' : art;
  const shownArtRef = React.useRef(shownArt);
  shownArtRef.current = shownArt;
  const [loadedArt, setLoadedArt] = useState<SplashArtKey | null>(null);
  const artLoaded = loadedArt === shownArt;
  useEffect(() => { setArtFailed(false); }, [art]);
  useEffect(() => {
    if (artLoaded) return undefined;
    const t = setTimeout(() => setLoadedArt(shownArtRef.current), 3000);
    return () => clearTimeout(t);
  }, [shownArt, artLoaded]);

  const rows = infoRows && infoRows.length > 0 ? infoRows : chips;
  const milkPair = MILK_PAIRS[Math.abs(dotIndex ?? 0) % MILK_PAIRS.length];
  const artTint = cardColours[Math.abs(dotIndex ?? 0) % cardColours.length].tint;

  return (
    <FadeSlideIn key={`${art}-${dotIndex ?? 0}`} style={S.root}>
      {/* Forest header: bottle + bubble ApnaDairy | role pill ... Skip, tagline row below */}
      <View style={S.header}>
        <View pointerEvents="none" style={S.gloss} />
        <View style={S.headerRow}>
        <AppImage source={BOTTLE} style={S.topLogo} resizeMode="contain" accessibilityLabel="Apna Dairy" />
        <BubbleWordmark fontSize={20} />
        {eyebrow ? (
          <>
            <View style={S.divider} />
            <View style={S.rolePill}>
              <Ionicons name={roleIcon} size={15} color={c.primaryDeep} />
              <Text style={S.rolePillText}>{eyebrow}</Text>
            </View>
          </>
        ) : null}
        <View style={S.spacer} />
        {skipLabel && onSkip ? (
          <Pressable onPress={onSkip} accessibilityRole="button" accessibilityLabel={skipLabel}
            style={({ pressed }) => [S.skipButton, pressed && S.pressed]}>
            <Text style={S.skipText}>{skipLabel}</Text>
          </Pressable>
        ) : null}
        </View>
        <View style={S.taglineRow}>
          <Text style={S.taglineUr} numberOfLines={1}>ٹیکنالوجی سے خالص دودھ — آپ کے قریب</Text>
          <Text style={S.tagline} numberOfLines={1}>Pure Milk with Technology, Near You</Text>
        </View>
      </View>

      {/* Full picture card — square, contain, never cropped */}
      <View style={[S.artWrap, { backgroundColor: artTint }]}>
        {!artLoaded ? <ActivityIndicator size="large" color={c.greenText} style={S.artSpinner} /> : null}
        <AppImage
          key={shownArt}
          source={ART[shownArt] ?? ART.cow}
          style={[S.art, !artLoaded && S.artHidden]}
          resizeMode={shownArt === 'welcome' ? 'cover' : 'contain'}
          accessibilityLabel={artLabel ?? 'Illustration'}
          onLoad={() => { if (shownArtRef.current === shownArt) setLoadedArt(shownArt); }}
          onError={() => {
            if (shownArt !== 'cow') setArtFailed(true);
            else setLoadedArt('cow');
          }}
        />
        <View pointerEvents="none" style={S.artGloss} />
      </View>

      {/* Zigzag/wave divider (screenshot standard): amber-outlined
          forest teeth bite into the picture's bottom edge, then the
          deep-forest text panel carries badges + copy + dots + CTA.
          Contrast: white headline / pale-mint body on splashGreen
          (8.8:1 light, 11.8:1 dark); amber CTA keeps dark label. */}
      <View style={S.panel}>
      <GoldenSilkWaves />
      <View style={S.zigzag}>
        <ZigzagDivider color={c.background} accent={c.secondary} />
      </View>
      {/* Info badge strip BELOW the picture (v1.0.8: badges moved
          down — never over the picture's top-right corner). Chips
          rotate through the fun card colours for the active mode. */}
      {rows && rows.length > 0 ? (
        <View style={S.badgeStrip}>
          {infoTitle ? (
            <View style={S.badgeTitle}>
              <Ionicons name="shield-checkmark" size={16} color={c.secondary} />
              <Text style={S.badgeTitleText} numberOfLines={1}>{infoTitle}</Text>
            </View>
          ) : null}
          <View style={S.badgeChips}>
            {rows.slice(0, 4).map((row, i) => {
              const chipPalette = [
                { fill: '#1f4d36', on: '#ffffff', icon: 'checkmark-circle' as const },
                { fill: '#f2b63d', on: '#173a28', icon: 'shield-checkmark' as const },
                { fill: '#b9d9a8', on: '#1f4d36', icon: 'car' as const },
                { fill: '#f6d9d7', on: '#7a1f2b', icon: 'checkmark-circle' as const },
              ];
              const col = chipPalette[i % chipPalette.length];
              return (
                <View key={row} style={[S.badgeChip, { backgroundColor: col.fill, borderColor: col.fill }]}>
                  <View pointerEvents="none" style={S.chipGloss} />
                  <Ionicons name={col.icon} size={16} color={col.on} />
                  <Text style={[S.badgeChipText, { color: col.on }]} numberOfLines={1}>{row}</Text>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Cream copy: title + subtitle, milk bottle/bowl at the side */}
      <View style={S.copy}>
        <Text style={S.headline}>{headline}</Text>
        <View pointerEvents="none" style={S.headlineSwoosh} />
        <Text style={S.body}>{body}</Text>
      </View>

      {dotTotal !== undefined && dotIndex !== undefined ? (
        <View style={S.dots}>
          {Array.from({ length: dotTotal }, (_, i) => (
            <View
              key={i}
              style={[
                S.dot,
                i === dotIndex
                  ? [S.dotActive, { backgroundColor: cardColours[i % cardColours.length].accent }]
                  : S.dotIdle,
              ]}
            />
          ))}
        </View>
      ) : null}

      <AppImage source={require('../../assets/welcome-milk.png')} style={S.milkGlass} resizeMode="contain" accessibilityLabel="" />
      <View style={S.breather} />

      <View style={S.cta}>
        {roleOptions && roleOptions.length > 0 ? (
          <View style={S.roleOptions}>
            {roleOptionsLabel ? <Text style={S.roleOptionsLabel}>{roleOptionsLabel}</Text> : null}
            {roleOptions.map((opt, i) => (
              <Pressable key={opt.role} onPress={opt.onPick} accessibilityRole="button"
                accessibilityLabel={opt.name}
                style={({ pressed }) => [S.roleCard, pressed && S.pressed]}>
                <View style={[S.roleIconCircle, { backgroundColor: cardColours[i % cardColours.length].fill }]}>
                  <Ionicons name={opt.icon} size={24} color={cardColours[i % cardColours.length].onFill} />
                </View>
                <View style={S.roleCardText}>
                  <Text style={S.roleCardName}>{opt.name}</Text>
                  <Text style={S.roleCardDesc} numberOfLines={1}>{opt.desc}</Text>
                </View>
                <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={22} color={c.accentText} />
              </Pressable>
            ))}
          </View>
        ) : buttonLabel && onButton ? (
          <>
          {loginLabel && onLogin ? (
            <Pressable onPress={onLogin} accessibilityRole="button" accessibilityLabel={loginLabel}
              style={({ pressed }) => [S.loginPill, pressed && S.pressed]}>
              <Ionicons name="person-outline" size={22} color="#7a1f2b" />
              <Text style={S.loginPromptText}>{loginPrompt ?? 'Already have an account?'}</Text>
              <Text style={S.loginText}>{loginLabel}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onButton} accessibilityRole="button"
            style={({ pressed }) => [S.button, pressed && S.pressed]}>
            <View pointerEvents="none" style={S.buttonGloss} />
            <Text style={S.buttonText}>{buttonLabel}</Text>
            <Ionicons name={isRTL ? 'arrow-back' : 'arrow-forward'} size={24} color="#ffffff" />
          </Pressable>
          </>
        ) : null}
      </View>
      </View>
    </FadeSlideIn>
  );
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette, width: number, height: number, topInset: number, bottomInset: number, isRTL: boolean) => {
  const narrow = width < 380;
  const short = height < 700;
  // Square artwork shown WHOLE: art box is square (contain), sized to
  // the width but capped by height so copy + CTA always fit.
  const artSize = Math.round(Math.min(width - 28, Math.max(200, height * 0.36)));
  const align = isRTL ? 'right' : 'left';
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.background, overflow: 'hidden' },
    header: {
      paddingTop: topInset + 10, paddingBottom: 12, paddingHorizontal: 18,
      backgroundColor: c.primaryDeep, borderBottomWidth: 4, borderBottomColor: c.secondary,
      borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden',
      shadowColor: c.shadow, shadowOpacity: 0.22, shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 }, elevation: 5, zIndex: 2,
    },
    headerRow: { flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 9 },
    taglineRow: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      justifyContent: 'space-between', gap: 10, marginTop: 7,
    },
    tagline: { flex: 1, fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold', color: c.white, textAlign: 'right' },
    taglineUr: { flex: 1, fontSize: 12, fontFamily: 'BricolageGrotesque_600SemiBold', color: '#f2b63d', textAlign: 'left' },
    gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '38%', backgroundColor: c.gloss },
    topLogo: { width: 38, height: 38 },
    divider: { width: 1, height: 24, backgroundColor: c.onDarkBorder },
    rolePill: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 5,
      backgroundColor: c.secondary, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5,
    },
    rolePillText: { fontSize: 13, fontFamily: 'BricolageGrotesque_700Bold', color: c.primaryDeep },
    spacer: { flex: 1 },
    skipButton: {
      paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999,
      backgroundColor: c.onDarkSoft, borderWidth: 1, borderColor: c.onDarkBorder,
    },
    skipText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: c.white },
    pressed: { opacity: 0.75 },
    // Full-bleed picture band; square art shown whole (contain) on a
    // rotating tint, zigzag panel edge bites into its bottom.
    artWrap: {
      alignSelf: 'stretch', height: artSize,
      overflow: 'hidden', backgroundColor: c.surfaceAlt,
    },
    panel: { flex: 1, backgroundColor: c.background, overflow: 'hidden' },
    zigzag: { marginTop: -18 },
    artSpinner: { position: 'absolute', alignSelf: 'center', top: '45%', zIndex: 1 },
    art: { width: '100%', height: '100%' },
    artHidden: { opacity: 0 },
    artGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '18%', backgroundColor: c.gloss },
    badgeStrip: { paddingHorizontal: 20, paddingTop: 10, gap: 8 },
    badgeTitle: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6,
      alignSelf: isRTL ? 'flex-end' : 'flex-start',
      backgroundColor: c.primary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1.5, borderColor: c.secondary,
      shadowColor: c.shadow, shadowOpacity: 0.22, shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 }, elevation: 3,
    },
    badgeTitleText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: c.white },
    badgeChips: {
      flexDirection: isRTL ? 'row-reverse' : 'row', flexWrap: 'wrap', gap: 8,
      alignItems: 'center', justifyContent: 'center',
    },
    badgeChip: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 6,
      borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 8, overflow: 'hidden',
      shadowColor: c.shadow, shadowOpacity: 0.20, shadowRadius: 5,
      shadowOffset: { width: 0, height: 2 }, elevation: 2,
    },
    chipGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%', backgroundColor: c.gloss },
    badgeChipText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold' },
    copy: { alignItems: 'center', paddingHorizontal: 28, paddingTop: short ? 10 : 14 },
    headlineSwoosh: { width: 150, height: 6, borderRadius: 3, backgroundColor: '#f2b63d', marginTop: 6, transform: [{ rotate: '-2deg' }] },
    milkGlass: { width: 190, height: short ? 62 : 86, alignSelf: 'center', marginTop: 4 },
    copyText: { flex: 1 },
    headline: {
      fontFamily: 'BricolageGrotesque_800ExtraBold',
      color: c.primary, textAlign: 'center', lineHeight: narrow ? 32 : 36, fontSize: narrow ? 30 : 34,
    },
    body: {
      fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted,
      textAlign: 'center', marginTop: 8, lineHeight: 23, fontSize: 16,
    },
    milkArt: { width: 92, height: 104 },
    milkBottle: {
      position: 'absolute', right: 0, top: 0, width: 62, height: 86,
      borderRadius: 16, borderWidth: 2, borderColor: c.card, backgroundColor: c.surfaceAlt,
    },
    milkBowl: {
      position: 'absolute', left: 0, bottom: 0, width: 64, height: 52,
      borderRadius: 16, borderWidth: 2, borderColor: c.card, backgroundColor: c.surfaceAlt,
    },
    dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: short ? 12 : 18 },
    dot: { height: 8, borderRadius: 4, marginHorizontal: 4 },
    dotActive: { width: 24, backgroundColor: c.primary },
    dotIdle: { width: 8, backgroundColor: c.border },
    breather: { flex: 1, minHeight: 10 },
    cta: { paddingHorizontal: 20, paddingBottom: Math.max(bottomInset, 12) + 14 },
    loginPill: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      backgroundColor: '#fbe9e7', borderWidth: 2, borderColor: '#e8a09a', borderRadius: 999,
      paddingVertical: 13, paddingHorizontal: 18, marginBottom: 14,
    },
    loginPromptText: { fontSize: 16, fontFamily: 'BricolageGrotesque_600SemiBold', color: '#7a1f2b' },
    loginText: { fontSize: 16, fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#7a1f2b', textDecorationLine: 'underline' },
    button: {
      height: 64, borderRadius: 22, backgroundColor: '#c93a3a', overflow: 'hidden', borderWidth: 2, borderColor: '#f0b3ad',
      flexDirection: isRTL ? 'row-reverse' : 'row', gap: 14,
      alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
      shadowColor: '#c93a3a', shadowOpacity: 0.35, shadowRadius: 14,
      shadowOffset: { width: 0, height: 7 }, elevation: 7,
    },
    buttonGloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '48%', backgroundColor: 'rgba(255,255,255,0.35)' },
    buttonText: { fontSize: 21, fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#ffffff' },
    roleOptions: { gap: 10 },
    roleOptionsLabel: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold', color: c.text, textAlign: 'center', marginBottom: 2 },
    roleCard: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      backgroundColor: c.card, borderRadius: 20, padding: 12, paddingHorizontal: 14, gap: 12,
      borderWidth: 1, borderColor: c.sectionBorder,
      shadowColor: c.shadow, shadowOpacity: 0.12, shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 }, elevation: 4,
    },
    roleIconCircle: {
      width: 48, height: 48, borderRadius: 24, backgroundColor: c.secondary,
      alignItems: 'center', justifyContent: 'center',
    },
    roleCardText: { flex: 1 },
    roleCardName: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: c.text, textAlign: align },
    roleCardDesc: { fontSize: 13, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted, marginTop: 1, textAlign: align },
  });
};
