// Screen wrapper: cream background, safe area, optional header.
import React from 'react';
import { SafeAreaView, View, Text, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';

interface Props {
  title?: string;
  subtitle?: string;
  // Optional background for the whole screen (Dark Mode on Profile
  // screens passes the dark background so the header strip matches).
  backgroundColor?: string;
  children: React.ReactNode;
}

// FIX: a non-string title/subtitle crashes <Text>. Render the header only
// for a non-empty string title, and the subtitle only for a string.
/** Standard page container for farmer screens. */
export function Screen({ title, subtitle, backgroundColor, children }: Props) {
  const titleText = typeof title === 'string' && title ? title : undefined;
  const subtitleText = typeof subtitle === 'string' && subtitle ? subtitle : undefined;
  return (
    <SafeAreaView style={[styles.safe, backgroundColor ? { backgroundColor } : null]}>
      {titleText ? (
        <View style={styles.header}>
          <Text style={styles.title}>{titleText}</Text>
          {subtitleText ? <Text style={styles.subtitle}>{subtitleText}</Text> : null}
        </View>
      ) : null}
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 24, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, color: colors.sage, marginTop: 4 },
  body: { flex: 1, paddingHorizontal: 20 },
});
