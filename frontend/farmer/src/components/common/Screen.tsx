// Screen wrapper: themed background, safe area, optional header.
import React from 'react';
import { SafeAreaView, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

interface Props {
  title?: string;
  subtitle?: string;
  // Optional background for the whole screen (overrides the theme one).
  backgroundColor?: string;
  children: React.ReactNode;
}

// FIX: a non-string title/subtitle crashes <Text>. Render the header only
// for a non-empty string title, and the subtitle only for a string.
/** Standard page container for farmer screens. */
export function Screen({ title, subtitle, backgroundColor, children }: Props) {
  const { colors } = useTheme();
  const titleText = typeof title === 'string' && title ? title : undefined;
  const subtitleText = typeof subtitle === 'string' && subtitle ? subtitle : undefined;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: backgroundColor ?? colors.background }]}>
      {titleText ? (
        <View style={[styles.header, { backgroundColor: colors.surfaceAlt, borderBottomColor: colors.border }]}>
          <Text style={[styles.title, { color: colors.text }]}>{titleText}</Text>
          {subtitleText ? <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitleText}</Text> : null}
        </View>
      ) : null}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  // v4: tinted header band (cream alt surface + bottom border) so the
  // page title never floats on bare page background.
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, borderBottomWidth: 1 },
  title: { fontSize: 24, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, marginTop: 4 },
  body: { flex: 1, paddingHorizontal: 20 },
});
