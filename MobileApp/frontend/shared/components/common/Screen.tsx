// Screen — cream background, safe area, rounded forest header band
// (screenshot standard: bottle logo + title, amber curve, gloss),
// RTL-aware header row for Urdu.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Logo } from '@shared/components/common/Logo';
import { BackButton } from '@shared/components/common/BackButton';
import { FadeSlideIn } from '@shared/components/common/Animated';

interface Props { title?: string; subtitle?: string; backgroundColor?: string; hideBack?: boolean; backFallback?: string; children: React.ReactNode; }

export function Screen({ title, subtitle, backgroundColor, hideBack, backFallback, children }: Props) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  const titleText = typeof title === 'string' && title ? title : undefined;
  const subtitleText = typeof subtitle === 'string' && subtitle ? subtitle : undefined;
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.safe, { backgroundColor: backgroundColor ?? c.background }]}>
      {titleText ? (
        <View style={[styles.header, { backgroundColor: c.primaryDeep, borderBottomColor: c.secondary, shadowColor: c.shadow, flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          <View pointerEvents="none" style={[styles.gloss, { backgroundColor: c.gloss }]} />
          {!hideBack ? <BackButton light fallback={backFallback} /> : null}
          <View style={[styles.logoDisc, { backgroundColor: c.white }]}>
            <Logo size={40} />
          </View>
          <View style={styles.headerText}>
            <Text numberOfLines={1} style={[styles.title, { color: c.white, textAlign: isRTL ? 'right' : 'left' }]}>{titleText}</Text>
            {subtitleText ? <Text numberOfLines={2} style={[styles.subtitle, { color: c.chatTint, textAlign: isRTL ? 'right' : 'left' }]}>{subtitleText}</Text> : null}
          </View>
          <View style={styles.dotRow}>
            <View style={[styles.amberDot, { backgroundColor: c.gBlue }]} />
            <View style={[styles.amberDot, { backgroundColor: c.gRed }]} />
            <View style={[styles.amberDot, { backgroundColor: c.secondary }]} />
            <View style={[styles.amberDot, { backgroundColor: c.gGreen }]} />
          </View>
        </View>
      ) : null}
      <FadeSlideIn style={styles.body}>{children}</FadeSlideIn>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 16, borderBottomWidth: 4, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: 'hidden', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  gloss: { position: 'absolute', top: 0, left: 0, right: 0, height: '38%' },
  logoDisc: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  headerText: { flex: 1 },
  title: { fontSize: 23, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 13, marginTop: 3, fontFamily: 'BricolageGrotesque_400Regular' },
  dotRow: { flexDirection: 'row', gap: 4 },
  amberDot: { width: 8, height: 8, borderRadius: 4 },
  body: { flex: 1, paddingHorizontal: 18, paddingBottom: 16 },
});
