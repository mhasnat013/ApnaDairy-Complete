// Screen — themed background, safe area, forest header band with the
// new bottle logo + Google dots, RTL-aware header row for Urdu.
import React from 'react';
import { SafeAreaView, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Logo } from '@shared/components/common/Logo';
import { BackButton } from '@shared/components/common/BackButton';

interface Props { title?: string; subtitle?: string; backgroundColor?: string; hideBack?: boolean; backFallback?: string; children: React.ReactNode; }

export function Screen({ title, subtitle, backgroundColor, hideBack, backFallback, children }: Props) {
  const { colors: c } = useTheme();
  const { isRTL } = useLanguage();
  const titleText = typeof title === 'string' && title ? title : undefined;
  const subtitleText = typeof subtitle === 'string' && subtitle ? subtitle : undefined;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: backgroundColor ?? c.background }]}>
      {titleText ? (
        <View style={[styles.header, { backgroundColor: c.primaryDeep, flexDirection: isRTL ? 'row-reverse' : 'row' }]}>
          {!hideBack ? <BackButton light fallback={backFallback} /> : null}
          <Logo size={46} />
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: c.white, textAlign: isRTL ? 'right' : 'left' }]}>{titleText}</Text>
            {subtitleText ? <Text style={[styles.subtitle, { color: c.chatTint, textAlign: isRTL ? 'right' : 'left' }]}>{subtitleText}</Text> : null}
          </View>
          <View style={styles.dots}>
            {[c.gBlue, c.gRed, c.gYellow, c.gGreen].map((d) => (
              <View key={d} style={[styles.dot, { backgroundColor: d }]} />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14, borderBottomWidth: 3, borderBottomColor: '#e2a93b' },
  headerText: { flex: 1 },
  title: { fontSize: 24, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, marginTop: 4 },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  body: { flex: 1, paddingHorizontal: 20, paddingBottom: 16 },
});
