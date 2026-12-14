// FarmerBits — screenshot-standard building blocks for Farmer screens
// (2026-12-14): picture banner with gloss + Google dots, picture thumb
// for list cards, amber icon disc. Theme tokens only (dark-mode safe);
// pictures via shared PictureImage (real URI wins, else bundled art).
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PictureImage, type PictureKind } from '@shared/components/common/PictureImage';
import { useTheme } from '@shared/theme/ThemeContext';

/** Wide picture card: photo, gloss sheen, amber edge, Google dots,
 *  optional bold title/subtitle over a forest scrim. */
export function FarmerBanner({ kind = 'farm', uri, title, subtitle, height = 132, seed, index }: {
  kind?: PictureKind; uri?: string | null; title?: string; subtitle?: string; height?: number;
  seed?: string | number | null; index?: number | null;
}) {
  const { colors: c } = useTheme();
  return (
    <View style={[styles.banner, { height, borderColor: c.secondary, shadowColor: c.primaryDeep, backgroundColor: c.surfaceAlt }]}>
      <PictureImage uri={uri} kind={kind} seed={seed ?? title ?? kind} index={index} style={StyleSheet.absoluteFill} label={title ?? 'ApnaDairy'} />
      <View style={[styles.gloss, { backgroundColor: c.gloss }]} />
      <View style={[styles.dots, { backgroundColor: c.primaryDeep }]}>
        {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => (
          <View key={d} style={[styles.dot, { backgroundColor: d, borderColor: c.white }]} />
        ))}
      </View>
      {title ? (
        <View style={[styles.scrim, { backgroundColor: c.primaryDeep }]}>
          <Text style={[styles.bannerTitle, { color: c.white }]} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={[styles.bannerSub, { color: c.chatTint }]} numberOfLines={2}>{subtitle}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Square picture thumb for list cards (rounded 16, amber ring). */
export function FarmerThumb({ kind = 'milk', uri, size = 64, seed, index }: {
  kind?: PictureKind; uri?: string | null; size?: number;
  seed?: string | number | null; index?: number | null;
}) {
  const { colors: c } = useTheme();
  return (
    <PictureImage uri={uri} kind={kind} seed={seed} index={index}
      style={{ width: size, height: size, borderRadius: 16, borderWidth: 2, borderColor: c.secondary }} />
  );
}

/** Amber disc with a forest icon — menu/list row leading mark. */
export function FarmerIconDisc({ name, size = 44 }: { name: string; size?: number }) {
  const { colors: c } = useTheme();
  return (
    <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.accentTint, borderColor: c.secondary }]}>
      <Ionicons name={name as never} size={size * 0.52} color={c.primaryDeep} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 20, borderWidth: 2, overflow: 'hidden', marginBottom: 16,
    shadowOpacity: 0.18, shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%', borderBottomLeftRadius: 60, borderBottomRightRadius: 60 },
  // Inside top-left on a forest pill: not clipped by the rounded
  // top-right corner and readable over light or dark picture art.
  dots: {
    position: 'absolute', top: 10, left: 12, flexDirection: 'row', gap: 5,
    borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6,
  },
  dot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1 },
  scrim: { position: 'absolute', left: 12, right: 12, bottom: 12, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, opacity: 0.92 },
  bannerTitle: { fontSize: 20, fontFamily: 'BricolageGrotesque_800ExtraBold' },
  bannerSub: { fontSize: 13, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
  disc: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
});
