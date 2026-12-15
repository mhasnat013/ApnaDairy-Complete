// Shared welcome/story screen — COMPLETE REMAKE v1.1.9 (2026-12-15)
// to Hasnat's reference picture: curved forest header (bottle logo +
// ApnaDairy + Urdu/EN tagline), FULL farm picture edge-to-edge,
// three-chip row (forest / amber / light-green), centered big forest
// title with amber swoosh, centered body, pill dots, milk glass +
// bowl, forest Continue button with amber border. Clean cream
// background — NO silk shapes, NO zigzag, NO gloss overlays, NO
// background decorations. Same design for welcome + Customer /
// Farmer / Rider story screens; role pill + chips come from caller.
import React, { useEffect, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

const BOTTLE = require('../../assets/boot-bottle-v123.png');
const MILK = require('../../assets/welcome-milk-v123.png');

export type SplashArtKey =
  | 'welcome'
  | 'cow'
  | 'customer-1' | 'customer-2' | 'customer-3' | 'customer-4'
  | 'farmer-1' | 'farmer-2' | 'farmer-3' | 'farmer-4'
  | 'rider-welcome' | 'rider-verify' | 'rider-earn' | 'rider-chat';

// Static requires (Metro needs literal paths — no dynamic require).
const ART: Record<string, number> = {
  welcome: require('../../assets/welcome-farm-v123.png'),
  cow: require('../../assets/splash-cow-v123.png'),
  'customer-1': require('../../assets/splash-customer-1-v123.png'),
  'customer-2': require('../../assets/splash-customer-2-v123.png'),
  'customer-3': require('../../assets/splash-customer-3-v123.png'),
  'customer-4': require('../../assets/splash-customer-4-v123.png'),
  'farmer-1': require('../../assets/splash-farmer-1-v123.png'),
  'farmer-2': require('../../assets/splash-farmer-2-v123.png'),
  'farmer-3': require('../../assets/splash-farmer-3-v123.png'),
  'farmer-4': require('../../assets/splash-farmer-4-v123.png'),
  'rider-welcome': require('../../assets/splash-rider-welcome-v123.png'),
  'rider-verify': require('../../assets/splash-rider-verify-v123.png'),
  'rider-earn': require('../../assets/splash-rider-earn-v123.png'),
  'rider-chat': require('../../assets/splash-rider-chat-v123.png'),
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

// Reference chip colours: forest, amber, light green (then repeat).
const CHIP_PALETTE = [
  { fill: '#1f4d36', on: '#ffffff', icon: 'checkmark-circle' as const },
  { fill: '#f2b63d', on: '#173a28', icon: 'shield-checkmark' as const },
  { fill: '#b9d9a8', on: '#1f4d36', icon: 'car' as const },
];

export function SplashScreen({
  headline, body, buttonLabel, onButton, roleOptionsLabel, roleOptions,
  art = 'cow', artLabel, eyebrow, roleIcon = 'basket', infoTitle, infoRows,
  chips, dotIndex, dotTotal, skipLabel, onSkip, loginLabel, loginPrompt, onLogin,
}: SplashScreenProps): React.JSX.Element {
  const { colors: c, dark } = useTheme();
  const { isRTL } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height, insets.top, insets.bottom, isRTL, dark);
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

  const rows = (infoRows && infoRows.length > 0 ? infoRows : chips) ?? [];

  return (
    <View style={S.root}>
      {/* Curved forest header: bottle + ApnaDairy | tagline UR/EN */}
      <View style={S.header}>
        <View style={S.headerRow}>
          <AppImage source={BOTTLE} style={S.topLogo} resizeMode="contain" accessibilityLabel="Apna Dairy" />
          <Text style={S.wordmark}>
            Apna<Text style={S.wordmarkAmber}>Dairy</Text>
          </Text>
          <View style={S.headerDivider} />
          <View style={S.taglineStack}>
            <Text style={S.taglineUr} numberOfLines={1}>ٹیکنالوجی سے خالص دودھ — آپ کے قریب</Text>
            <Text style={S.tagline} numberOfLines={1}>Pure Milk with Technology, Near You</Text>
          </View>
        </View>
        {eyebrow || (skipLabel && onSkip) ? (
          <View style={S.roleRow}>
            {eyebrow ? (
              <View style={S.rolePill}>
                <Ionicons name={roleIcon} size={15} color={c.primaryDeep} />
                <Text style={S.rolePillText}>{eyebrow}</Text>
              </View>
            ) : null}
            {infoTitle ? <Text style={S.infoTitle} numberOfLines={1}>{infoTitle}</Text> : <View style={{ flex: 1 }} />}
            {skipLabel && onSkip ? (
              <Pressable onPress={onSkip} accessibilityRole="button" accessibilityLabel={skipLabel}
                style={({ pressed }) => [S.skipButton, pressed && S.pressed]}>
                <Text style={S.skipText}>{skipLabel}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={S.scroll}
        bounces={false}
      >
        {/* Full farm picture, edge to edge */}
        <View style={S.artWrap}>
          {!artLoaded ? <ActivityIndicator size="large" color={c.greenText} style={S.artSpinner} /> : null}
          <AppImage
            key={shownArt}
            source={ART[shownArt] ?? ART.cow}
            style={[S.art, !artLoaded && S.artHidden]}
            resizeMode="cover"
            accessibilityLabel={artLabel ?? 'Illustration'}
            onLoad={() => { if (shownArtRef.current === shownArt) setLoadedArt(shownArt); }}
            onError={() => {
              if (shownArt !== 'cow') setArtFailed(true);
              else setLoadedArt('cow');
            }}
          />
        </View>

        {/* Three-chip row */}
        {rows.length > 0 ? (
          <View style={S.chipRow}>
            {rows.slice(0, 3).map((row, i) => {
              const col = CHIP_PALETTE[i % CHIP_PALETTE.length];
              return (
                <View key={row} style={[S.chip, { backgroundColor: col.fill, flex: Math.max(row.length, 10) }]}>
                  <Ionicons name={col.icon} size={15} color={col.on} />
                  <Text style={[S.chipText, { color: col.on }]} numberOfLines={1} adjustsFontSizeToFit>
                    {row}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Centered title + body */}
        <View style={S.copy}>
          <Text style={S.headline}>{headline}</Text>
          <View pointerEvents="none" style={S.swoosh} />
          <Text style={S.body}>{body}</Text>
        </View>

        {dotTotal !== undefined && dotIndex !== undefined ? (
          <View style={S.dots}>
            {Array.from({ length: dotTotal }, (_, i) => (
              <View key={i} style={[S.dot, i === dotIndex ? S.dotActive : S.dotIdle]} />
            ))}
          </View>
        ) : null}

        {/* Milk glass + bowl */}
        <View style={S.milkWrap}>
          <AppImage source={MILK} style={S.milkGlass} resizeMode="contain" accessibilityLabel="" />
        </View>

        <View style={S.cta}>
          {roleOptions && roleOptions.length > 0 ? (
            <View style={S.roleOptions}>
              {roleOptionsLabel ? <Text style={S.roleOptionsLabel}>{roleOptionsLabel}</Text> : null}
              {roleOptions.map((opt) => (
                <Pressable key={opt.role} onPress={opt.onPick} accessibilityRole="button"
                  accessibilityLabel={opt.name}
                  style={({ pressed }) => [S.roleCard, pressed && S.pressed]}>
                  <View style={S.roleIconCircle}>
                    <Ionicons name={opt.icon} size={24} color={c.primaryDeep} />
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
                <Text style={S.buttonText}>{buttonLabel}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (
  c: Palette, width: number, height: number,
  topInset: number, bottomInset: number, isRTL: boolean, dark: boolean,
) => {
  const narrow = width < 380;
  const short = height < 720;
  const align = isRTL ? 'right' : 'left';
  return StyleSheet.create({
    // Clean cream (dark: theme background). No decorations.
    root: { flex: 1, backgroundColor: c.background },
    scroll: { flexGrow: 1, paddingBottom: Math.max(bottomInset, 12) + 16 },
    header: {
      paddingTop: topInset + 10, paddingBottom: 16, paddingHorizontal: 18,
      backgroundColor: c.primaryDeep,
      borderBottomWidth: 5, borderBottomColor: c.secondary,
      borderBottomLeftRadius: 36, borderBottomRightRadius: 36,
      zIndex: 2,
    },
    headerRow: { flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 },
    topLogo: { width: 38, height: 38 },
    wordmark: {
      fontSize: narrow ? 21 : 24, fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#ffffff',
    },
    wordmarkAmber: { color: '#f2b63d' },
    headerDivider: { width: 1.5, height: 36, backgroundColor: 'rgba(255,255,255,0.45)' },
    taglineStack: { flex: 1, gap: 2 },
    taglineUr: { fontSize: 10.5, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff', textAlign: 'right' },
    tagline: { fontSize: 10.5, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff', textAlign: 'right' },
    roleRow: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      gap: 10, marginTop: 10,
    },
    rolePill: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 5,
      backgroundColor: c.secondary, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6,
    },
    rolePillText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: c.primaryDeep },
    infoTitle: { flex: 1, fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff', textAlign: align },
    skipButton: {
      paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999,
      borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)',
    },
    skipText: { fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold', color: '#ffffff' },
    pressed: { opacity: 0.8 },
    artWrap: {
      width: '100%', aspectRatio: short ? 1.65 : 1.5, overflow: 'hidden',
      backgroundColor: c.surfaceAlt,
      borderBottomLeftRadius: 36, borderBottomRightRadius: 36,
    },
    artSpinner: { position: 'absolute', alignSelf: 'center', top: '45%', zIndex: 1 },
    art: { width: '100%', height: '100%' },
    artHidden: { opacity: 0 },
    chipRow: {
      flexDirection: isRTL ? 'row-reverse' : 'row', gap: 8,
      paddingHorizontal: 16, marginTop: 18,
    },
    chip: {
      flex: 1, flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      justifyContent: 'center', gap: 4, borderRadius: 999,
      paddingHorizontal: 7, paddingVertical: 11,
    },
    chipText: { fontSize: 11.5, fontFamily: 'BricolageGrotesque_700Bold', flexShrink: 1 },
    copy: { alignItems: 'center', paddingHorizontal: 30, marginTop: short ? 16 : 24 },
    headline: {
      fontFamily: 'BricolageGrotesque_800ExtraBold',
      color: dark ? c.text : c.primary, textAlign: 'center',
      fontSize: narrow ? 34 : 40, lineHeight: narrow ? 40 : 46,
    },
    swoosh: {
      width: 150, height: 6, borderRadius: 3, backgroundColor: '#f2b63d',
      marginTop: 8, transform: [{ rotate: '-2deg' }],
    },
    body: {
      fontFamily: 'BricolageGrotesque_400Regular', color: dark ? c.textMuted : '#2e4a3a',
      textAlign: 'center', marginTop: 14, lineHeight: 25, fontSize: 17,
    },
    dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: short ? 16 : 22 },
    dot: { height: 9, borderRadius: 5, marginHorizontal: 4 },
    dotActive: { width: 30, backgroundColor: dark ? '#7ddba8' : c.primary },
    dotIdle: { width: 22, backgroundColor: dark ? 'rgba(255,255,255,0.3)' : '#c9dcbc' },
    milkWrap: {
      width: 230, height: short ? 78 : 96, alignSelf: 'center',
      marginTop: short ? 12 : 18, overflow: 'hidden',
    },
    // welcome-milk-v123.png has dots/waves baked in at top/bottom — crop
    // them out so only the glass + bowl show.
    milkGlass: { width: 230, height: 150, marginTop: -36 },
    cta: { paddingHorizontal: 20, marginTop: short ? 14 : 20 },
    loginPill: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      backgroundColor: '#fbe9e7', borderWidth: 2, borderColor: '#e8a09a', borderRadius: 999,
      paddingVertical: 13, paddingHorizontal: 18, marginBottom: 14,
    },
    loginPromptText: { fontSize: 16, fontFamily: 'BricolageGrotesque_600SemiBold', color: '#7a1f2b' },
    loginText: { fontSize: 16, fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#7a1f2b', textDecorationLine: 'underline' },
    // Reference Continue: forest fill, amber border, white label.
    button: {
      height: 66, borderRadius: 24, backgroundColor: c.primaryDeep,
      borderWidth: 3, borderColor: c.secondary,
      alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24,
    },
    buttonText: { fontSize: 22, fontFamily: 'BricolageGrotesque_800ExtraBold', color: '#ffffff' },
    roleOptions: { gap: 10 },
    roleOptionsLabel: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold', color: c.text, textAlign: 'center', marginBottom: 2 },
    roleCard: {
      flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center',
      backgroundColor: c.card, borderRadius: 20, padding: 12, paddingHorizontal: 14, gap: 12,
      borderWidth: 1, borderColor: c.sectionBorder,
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
