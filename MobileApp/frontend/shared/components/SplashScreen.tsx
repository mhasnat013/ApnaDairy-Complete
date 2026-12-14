// Shared splash screen — one layout for every welcome screen (generic
// welcome + each role's 4 story screens). Deep-blue brand surface,
// full-bleed square art (the whole scene, never cropped), white copy,
// Google-yellow CTA, dots, Skip.
//
// REDESIGN 2026-12-04 ("make it the best"): the old layout centred the
// copy in a flex:1 area, which left a big dead green void above the
// headline and another one above the button — the screen felt empty.
// The new layout is a tight vertical rhythm: art, then a top-aligned copy
// group (eyebrow + headline + body + dots/chips), one flex spacer that
// absorbs leftover height as a single intentional band, then the CTA
// pinned at the bottom. No scroll, no void, no clipped text at 360px.
// The art is picked by key so the rider flow can reuse this component
// too (rider-welcome / rider-verify / rider-earn / rider-chat).
//
// The splash is a fixed brand surface: it looks the same in light and
// dark mode, so the background comes from the theme (splashGreen deep
// blue + Google yellow, identical in both palettes) and the white text
// is a literal brand value, not a theme token. The CTA label is DARK
// (c.primaryDeep, 4.59:1 on the yellow fill) — white on yellow is
// 1.9:1 and must never be used. The bottle logo is never tinted or
// faded: no opacity/tintColor on it, so it renders at full strength.
//
// RESPONSIVE (2026-12-04): root has overflow: 'hidden' — the yellow
// circle (right: -150) used to stick 150px past the right edge, which
// expanded the mobile layout viewport from 360px to 510px and clipped
// everything on the right. Art is full-bleed at the top on normal
// screens (width 100%, square, no margins/box) so there is no visible
// seam; on very short screens it shrinks (centred, plain blue margins)
// so headline + CTA still fit without scrolling. Skip is an absolute
// overlay with its own dark pill background + zIndex, inside safe
// padding — never under or clipped by the yellow corner.
//
// LOADING (2026-12-04): the art shows a spinner until it arrives, and
// a prefetched/cached image can fire onLoad before a reset effect runs,
// so there is NO reset — `loadedArt` records WHICH art has loaded and
// `artLoaded` is derived from it. A 3s safety timeout shows the image
// anyway so it can NEVER spin forever; onError falls back to the cow.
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
import { useTheme } from '@shared/theme/ThemeContext';

/** The bottle lockup (THEME 2026-12-09): the bottle WITH "Apna Dairy"
 *  written on it is the logo on every splash screen — the top row
 *  carries it at top-left, next to Skip. */
const BOTTLE = require('../../assets/boot-bottle.png');

/** Fixed white for the splash's headline/body/button text (brand surface). */
const SPLASH_WHITE = '#ffffff';
/** Google yellow for the eyebrow label on deep blue (4.59:1). */
const EYEBROW_YELLOW = '#e2a93b';

/** One art key per splash screen. The ART map below lists every image in
 *  assets/ — a key with no file falls back to the v3 cow so the bundle
 *  never breaks. */
export type SplashArtKey =
  | 'cow'
  | 'customer-1'
  | 'customer-2'
  | 'customer-3'
  | 'customer-4'
  | 'farmer-1'
  | 'farmer-2'
  | 'farmer-3'
  | 'farmer-4'
  | 'rider-welcome'
  | 'rider-verify'
  | 'rider-earn'
  | 'rider-chat';

// Static requires (Metro needs literal paths — no dynamic require).
const ART: Record<string, number> = {
  cow: require('../../assets/splash-cow.png'),
  'customer-1': require('../../assets/splash-customer-1.png'),
  'customer-2': require('../../assets/splash-customer-2.png'),
  'farmer-1': require('../../assets/splash-farmer-1.png'),
  'farmer-2': require('../../assets/splash-farmer-2.png'),
  'customer-3': require('../../assets/splash-customer-3.png'),
  'customer-4': require('../../assets/splash-customer-4.png'),
  'farmer-3': require('../../assets/splash-farmer-3.png'),
  'farmer-4': require('../../assets/splash-farmer-4.png'),
  'rider-welcome': require('../../assets/splash-rider-welcome.png'),
  'rider-verify': require('../../assets/splash-rider-verify.png'),
  'rider-earn': require('../../assets/splash-rider-earn.png'),
  'rider-chat': require('../../assets/splash-rider-chat.png'),
};

/** Preload a splash image so the next screen never shows blank green.
 *  Safe to call on web and native; failures are ignored. */
export function prefetchSplashArt(art: SplashArtKey) {
  try {
    const src = Image.resolveAssetSource(ART[art] ?? ART.cow);
    if (src?.uri) {
      Image.prefetch(src.uri).catch(() => undefined);
    }
  } catch {
    // Never break the splash flow over a preload.
  }
}

/** One "Continue as" role choice (generic welcome only): a tinted
 *  card with a yellow icon circle, name + short desc, chevron — the same
 *  visual language as the CategorySelector cards. */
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
  /** Single yellow CTA; omit when roleOptions are shown instead. */
  buttonLabel?: string;
  onButton?: () => void;
  /** "Continue as" role choices, rendered in place of the CTA button. */
  roleOptionsLabel?: string;
  roleOptions?: SplashRoleOption[];
  /** Which illustration to show; defaults to the v3 cow. */
  art?: SplashArtKey;
  /** Accessibility label for the illustration. */
  artLabel?: string;
  /** Small caps label above the headline (e.g. the role name). */
  eyebrow?: string;
  /** Small trust pills under the body (generic welcome only). */
  chips?: string[];
  /** Current dot (0-based) and total dots; omit to hide the indicator. */
  dotIndex?: number;
  dotTotal?: number;
  /** Optional Skip link, top-right. */
  skipLabel?: string;
  onSkip?: () => void;
}

/** One splash screen: deep blue + yellow circle + full-bleed art +
 *  white copy with eyebrow hierarchy + yellow CTA. */
export function SplashScreen({
  headline,
  body,
  buttonLabel,
  onButton,
  roleOptionsLabel,
  roleOptions,
  art = 'cow',
  artLabel,
  eyebrow,
  chips,
  dotIndex,
  dotTotal,
  skipLabel,
  onSkip,
}: SplashScreenProps): React.JSX.Element {
  const { colors: c } = useTheme();
  const { width, height } = useWindowDimensions();
  const S = makeStyles(c, width, height, (roleOptions?.length ?? 0) > 0);
  // Loading state: show a spinner in the art area until the image
  // arrives, so the screen is never blank blue. `loadedArt` records
  // WHICH art has reported loaded (see the header comment for the race
  // this avoids); the Image is keyed by art so it remounts per screen.
  const [artFailed, setArtFailed] = useState(false);
  const shownArt: SplashArtKey = artFailed ? 'cow' : art;
  const shownArtRef = React.useRef(shownArt);
  shownArtRef.current = shownArt;
  const [loadedArt, setLoadedArt] = useState<SplashArtKey | null>(null);
  const artLoaded = loadedArt === shownArt;
  useEffect(() => {
    setArtFailed(false);
  }, [art]);
  useEffect(() => {
    if (artLoaded) return undefined;
    const t = setTimeout(() => setLoadedArt(shownArtRef.current), 3000);
    return () => clearTimeout(t);
  }, [shownArt, artLoaded]);

  return (
    <View style={S.root}>
      <View style={S.yellowCircle} />
      {/* THEME 2026-12-09: the bottle logo sits top-left on every splash
          screen (the art is the story picture, not the logo); Skip stays
          top-right when present. */}
      <View style={S.topRow}>
        <AppImage
          source={BOTTLE}
          style={S.topLogo}
          resizeMode="contain"
          accessibilityLabel="Apna Dairy"
        />
        <View style={S.spacer} />
        {onSkip && skipLabel ? (
          <Pressable
            onPress={onSkip}
            accessibilityRole="button"
            accessibilityLabel="Skip welcome"
            hitSlop={16}
            // Neutral press only: subtle opacity, never a coloured flash
            // (see S.pressed). The browser tap highlight is killed
            // globally in global.css.
            style={({ pressed }) => [S.skipButton, pressed && S.pressed]}
          >
            <Text style={S.skipText}>{skipLabel}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={S.artWrap}>
        {!artLoaded ? (
          <ActivityIndicator size="large" color={SPLASH_WHITE} style={S.artSpinner} />
        ) : null}
        <AppImage
          key={shownArt}
          source={ART[shownArt] ?? ART.cow}
          style={[S.art, !artLoaded && S.artHidden]}
          resizeMode="cover"
          accessibilityLabel={artLabel ?? 'Illustration'}
          onLoad={() => {
            if (shownArtRef.current === shownArt) setLoadedArt(shownArt);
          }}
          onError={() => {
            // Never spin on a broken image: fall back to the cow, and if
            // even the cow fails, show it anyway (the timeout covers it).
            if (shownArt !== 'cow') setArtFailed(true);
            else setLoadedArt('cow');
          }}
        />
      </View>

      <View style={S.copy}>
        {eyebrow ? <Text style={S.eyebrow}>{eyebrow}</Text> : null}
        <Text style={S.headline}>{headline}</Text>
        <Text style={S.body}>{body}</Text>
        {chips && chips.length > 0 ? (
          <View style={S.chips}>
            {chips.map((chip) => (
              <View key={chip} style={S.chip}>
                <Ionicons name="checkmark-circle" size={14} color={EYEBROW_YELLOW} />
                <Text style={S.chipText}>{chip}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {dotTotal !== undefined && dotIndex !== undefined ? (
          <View style={S.dots}>
            {Array.from({ length: dotTotal }, (_, i) => (
              <View key={i} style={[S.dot, i === dotIndex ? S.dotActive : S.dotIdle]} />
            ))}
          </View>
        ) : null}
      </View>

      {/* One flex spacer absorbs leftover height as a single breathing
       *  band above the CTA — the copy no longer floats in a void. */}
      <View style={S.breather} />

      <View style={S.cta}>
        {roleOptions && roleOptions.length > 0 ? (
          <View style={S.roleOptions}>
            {roleOptionsLabel ? (
              <Text style={S.roleOptionsLabel}>{roleOptionsLabel}</Text>
            ) : null}
            {roleOptions.map((opt) => (
              <Pressable
                key={opt.role}
                onPress={opt.onPick}
                accessibilityRole="button"
                accessibilityLabel={`Continue as ${opt.name}`}
                style={({ pressed }) => [S.roleCard, pressed && S.pressed]}
              >
                <View style={S.roleIconCircle}>
                  <Ionicons name={opt.icon} size={24} color={c.primaryDeep} />
                </View>
                <View style={S.roleCardText}>
                  <Text style={S.roleCardName}>{opt.name}</Text>
                  <Text style={S.roleCardDesc} numberOfLines={1}>
                    {opt.desc}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={22} color={c.blueText} />
              </Pressable>
            ))}
          </View>
        ) : buttonLabel && onButton ? (
          <Pressable
            onPress={onButton}
            accessibilityRole="button"
            style={({ pressed }) => [S.button, pressed && S.pressed]}
          >
            <Text style={S.buttonText}>{buttonLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const makeStyles = (
  c: ReturnType<typeof useTheme>['colors'],
  width: number,
  height: number,
  hasRoleOptions = false,
) => {
  // Art: as wide as the screen (edge-to-edge on phones), capped at
  // 640px on wide screens; on very short screens it shrinks so the
  // headline + CTA still fit without scrolling. 360x800 -> 360 (full
  // bleed); 1920x1080 -> 640; 360x640 -> 300. With role options the
  // three cards need the room, so the art shrinks further (360x800 ->
  // 320; 360x640 -> 200) and the CTA area holds the cards instead.
  const artSide = Math.round(
    Math.min(width, Math.max(hasRoleOptions ? 200 : 260, height - (hasRoleOptions ? 480 : 340)), 640),
  );
  const narrow = width < 380;
  const short = height < 700;
  return StyleSheet.create({
    // overflow: 'hidden' contains the yellow circle (right: -150) — without
    // it the circle expands the mobile layout viewport to 510px and
    // everything on the right gets clipped.
    root: { flex: 1, backgroundColor: c.splashGreen, overflow: 'hidden' },
    // Big Google-yellow circle, top-right, mostly off-canvas.
    // (Hidden behind the full-bleed art on phones; visible on wide
    // screens where the art is capped.)
    yellowCircle: {
      position: 'absolute',
      top: -150,
      right: -150,
      width: 300,
      height: 300,
      borderRadius: 150,
      backgroundColor: c.crimson,
    },
    // Absolute overlay over the full-bleed art: Skip floats on the art
    // with its own dark pill background, inside safe padding — the yellow
    // corner can never clip it.
    topRow: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: short ? 40 : 52,
      paddingHorizontal: 20,
      zIndex: 10,
    },
    spacer: { flex: 1 },
    // THEME 2026-12-09: the bottle lockup, top-left on every splash.
    topLogo: { width: 40, height: 40 },
    // Rectangular (radius 8) Skip — same button shape as everywhere else.
    skipButton: {
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: 8,
      backgroundColor: 'rgba(0,0,0,0.28)',
      zIndex: 10,
    },
    // NEUTRAL press state, used by every Pressable on this screen:
    // subtle opacity only — never yellow, never red, no coloured flash
    // on the button or the content around it.
    pressed: { opacity: 0.7 },
    skipText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: SPLASH_WHITE },
    // Full-bleed band at the top: no side margins, no rounded box, no
    // separate blue box behind the picture.
    artWrap: { width: '100%', alignItems: 'center', justifyContent: 'center' },
    artSpinner: { position: 'absolute', zIndex: 1 },
    art: { width: artSide, height: artSide, zIndex: 2 },
    // Invisible but still laid out, so nothing jumps when the image pops in.
    artHidden: { opacity: 0 },
    // Copy group: top-aligned directly under the art with a fixed rhythm
    // (no flex centring, so no dead void can open above the headline).
    copy: {
      alignItems: 'center',
      paddingHorizontal: 32,
      paddingTop: short ? 20 : 28,
    },
    eyebrow: {
      fontSize: 12,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: EYEBROW_YELLOW,
      // No letterSpacing: it breaks joining in the Urdu rendering of
      // the same label (Arabic script must join).
      textTransform: 'uppercase',
      marginBottom: 10,
    },
    headline: {
      fontSize: narrow ? 27 : 30,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: SPLASH_WHITE,
      textAlign: 'center',
      lineHeight: narrow ? 34 : 38,
      letterSpacing: -0.3,
    },
    body: {
      fontSize: 16,
      fontFamily: 'BricolageGrotesque_400Regular',
      color: SPLASH_WHITE,
      opacity: 0.88,
      textAlign: 'center',
      marginTop: 12,
      lineHeight: 25,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 8,
      marginTop: 20,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.25)',
    },
    chipText: {
      fontSize: 13,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: SPLASH_WHITE,
    },
    dots: { flexDirection: 'row', alignItems: 'center', marginTop: short ? 18 : 26 },
    dot: { height: 10, borderRadius: 5, marginHorizontal: 5 },
    dotActive: { width: 32, backgroundColor: c.crimson },
    dotIdle: { width: 10, backgroundColor: SPLASH_WHITE, opacity: 0.4 },
    // Single breathing band between the copy group and the CTA.
    breather: { flex: 1, minHeight: 12 },
    cta: { paddingHorizontal: 24, paddingBottom: short ? 28 : 40 },
    button: {
      height: 56,
      borderRadius: 8,
      backgroundColor: c.crimson,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      // Soft lift so the CTA reads as the primary action, not a flat bar.
      shadowColor: '#000000',
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
    buttonText: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', color: c.primaryDeep },
    // "Continue as" role choices: tinted cards (never plain white)
    // with yellow icon circles,
    // same language as the CategorySelector cards, compact (icon 48,
    // single-line desc) so all three fit under the art at 360px.
    roleOptions: { gap: short ? 8 : 10 },
    roleOptionsLabel: {
      fontSize: 15,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: SPLASH_WHITE,
      textAlign: 'center',
      marginBottom: 2,
    },
    roleCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 18,
      padding: short ? 10 : 12,
      paddingHorizontal: 14,
      gap: 12,
      shadowColor: '#000000',
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    roleIconCircle: {
      width: short ? 44 : 48,
      height: short ? 44 : 48,
      borderRadius: short ? 22 : 24,
      backgroundColor: c.crimson,
      alignItems: 'center',
      justifyContent: 'center',
    },
    roleCardText: { flex: 1 },
    roleCardName: {
      fontSize: 17,
      fontFamily: 'BricolageGrotesque_700Bold',
      color: c.text,
    },
    roleCardDesc: {
      fontSize: 13,
      fontFamily: 'BricolageGrotesque_400Regular',
      // Theme textMuted on the tinted card (6.42:1 light / 8.84:1 dark).
      color: c.textMuted,
      marginTop: 1,
    },
  });
};
