// RiderChrome — screenshot-standard chrome for every rider screen
// (2026-12-14): forest glossy header (bottle logo, bold white title,
// amber bottom border, Google dots, optional back / bell), cream body,
// safe-area top. Mirrors shared Screen + gloss + bell slot, which the
// shared header has no room for. All colours are theme tokens, so dark
// mode (deep green) follows automatically.
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Logo } from '@shared/components/common/Logo';
import { BackButton } from '@shared/components/common/BackButton';
import { PictureImage, type PictureKind } from '@shared/components/common/PictureImage';
import { RiderDrawer } from '@rider/components/RiderDrawer';

export function GoogleDots() {
  const { colors: c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 5 }}>
      {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => (
        <View key={d} style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: d }} />
      ))}
    </View>
  );
}

/** Gloss strip for the top of a coloured/picture surface. Parent needs
 *  overflow:'hidden' + matching radius. */
export function Gloss({ radius = 20 }: { radius?: number }) {
  const { colors: c } = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, height: '22%',
        backgroundColor: c.gloss,
        borderTopLeftRadius: radius, borderTopRightRadius: radius,
      }}
    />
  );
}

export function RiderScreen({
  title, subtitle, backFallback, onBell, bellLabel, menu = true, children,
}: {
  title: string;
  subtitle?: string;
  /** Set on sub-screens; omit on tab roots (no back button). */
  backFallback?: string;
  onBell?: () => void;
  bellLabel?: string;
  /** Hamburger side menu (inDrive-style drawer). Tab roots only;
   *  sub-screens keep the corner back button instead. */
  menu?: boolean;
  children: React.ReactNode;
}) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.background }}>
      <View
        style={{
          backgroundColor: c.primary, overflow: 'hidden',
          flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12,
          paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14,
          borderBottomWidth: 3, borderBottomColor: c.accent,
        }}
      >
        <Gloss radius={0} />
        {backFallback ? (
          <BackButton light fallback={backFallback} />
        ) : menu ? (
          <Pressable
            onPress={() => setDrawerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Menu"
            hitSlop={10}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: c.accent }}
          >
            <Ionicons name="menu" size={26} color={c.white} />
          </Pressable>
        ) : null}
        <View style={{ backgroundColor: c.white, borderRadius: 23, padding: 2 }}>
          <Logo size={42} />
        </View>
        <View style={{ flex: 1 }}>
          <Text
            numberOfLines={1}
            style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 23, color: c.white, textAlign: isRTL ? 'right' : 'left' }}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={2}
              style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.chatTint, marginTop: 2, textAlign: isRTL ? 'right' : 'left' }}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
        <GoogleDots />
        {onBell ? (
          <Pressable
            onPress={onBell}
            accessibilityRole="button"
            accessibilityLabel={bellLabel}
            hitSlop={10}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: c.accent }}
          >
            <Ionicons name="notifications-outline" size={22} color={c.white} />
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1, paddingHorizontal: 16 }}>{children}</View>
      <RiderDrawer visible={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </SafeAreaView>
  );
}

/** Picture hero card: real photo when the data has one, bundled rider
 *  artwork otherwise (PictureImage contract), gloss + bold heading. */
export function RiderHero({
  uri, kind = 'rider', heading, sub, height = 150, seed, index,
}: {
  uri?: string | null;
  kind?: PictureKind;
  heading: string;
  sub?: string;
  height?: number;
  seed?: string | number | null;
  index?: number | null;
}) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  return (
    <View
      style={{
        borderRadius: 20, overflow: 'hidden', marginTop: 16,
        borderWidth: 1, borderColor: c.sectionBorder, backgroundColor: c.surface,
        shadowColor: c.primaryDeep, shadowOpacity: 0.18, shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 }, elevation: 4,
      }}
    >
      <PictureImage uri={uri} kind={kind} seed={seed ?? heading} index={index} label={heading} style={{ width: '100%', height }} />
      <Gloss />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, backgroundColor: c.surface }}>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 19, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
            {heading}
          </Text>
          <GoogleDots />
        </View>
        {sub ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 3, textAlign: isRTL ? 'right' : 'left' }}>
            {sub}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Bold section heading with Google dots, screenshot style. */
export function SectionTitle({ children }: { children: string }) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  return (
    <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 10 }}>
      <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 19, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
        {children}
      </Text>
      <GoogleDots />
    </View>
  );
}
