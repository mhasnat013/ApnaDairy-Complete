// Screen wrapper: cream background, safe area, optional header.
import React from 'react';
import { SafeAreaView, View, Text, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { colors } from '../../theme/colors';
import { enterFade } from './AnimatedPressable';

interface Props {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
}

// FIX: a non-string title/subtitle crashes <Text>. Render the header only
// for a non-empty string title, and the subtitle only for a string.
/** Standard page container for farmer screens. */
export function Screen({ title, subtitle, children }: Props) {
  const titleText = typeof title === 'string' && title ? title : undefined;
  const subtitleText = typeof subtitle === 'string' && subtitle ? subtitle : undefined;
  return (
    <SafeAreaView style={styles.safe}>
      <Animated.View entering={enterFade} style={styles.fill}>
        {titleText ? (
          <View style={styles.header}>
            <Text style={styles.title}>{titleText}</Text>
            {subtitleText ? <Text style={styles.subtitle}>{subtitleText}</Text> : null}
          </View>
        ) : null}
        <View style={styles.body}>{children}</View>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  fill: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 },
  title: { fontSize: 24, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  subtitle: { fontSize: 14, color: colors.sage, marginTop: 4 },
  body: { flex: 1, paddingHorizontal: 20 },
});
