// EmptyState — designed empty-list message (v4).
// Never a blank white page: a tinted, bordered panel with an amber icon
// disc, title, message and an optional CTA button. Props are backward
// compatible — existing callers pass title/message only.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { AppButton } from '@shared/components/common/AppButton';

interface Props {
  title: string;
  message?: string;
  /** Single-letter mark inside the amber disc (default "!"). No emoji. */
  mark?: string;
  /** Optional CTA below the message. */
  actionLabel?: string;
  onAction?: () => void;
}

// FIX: a non-string title/message crashes <Text>. Coerce to strings.
/** Centered empty-state panel on a tinted, bordered surface. */
export function EmptyState({ title, message, mark, actionLabel, onAction }: Props) {
  const { colors } = useTheme();
  const titleText = typeof title === 'string' ? title : '';
  const messageText = typeof message === 'string' ? message : '';
  const markText = typeof mark === 'string' && mark ? mark : '!';
  return (
    <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.sectionBorder, shadowColor: colors.shadow }]}>
      <View style={[styles.disc, { backgroundColor: colors.accentTint, borderWidth: 2, borderColor: colors.secondary }]}>
        <Text style={[styles.discMark, { color: colors.accentText }]}>{markText}</Text>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{titleText}</Text>
      {messageText ? <Text style={[styles.message, { color: colors.textMuted }]}>{messageText}</Text> : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <AppButton label={actionLabel} onPress={onAction} variant="yellow" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32,
    borderWidth: 1, borderRadius: 24, marginHorizontal: 16, shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3, marginVertical: 16,
  },
  disc: {
    width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 12,
  },
  discMark: { fontSize: 28, fontFamily: 'BricolageGrotesque_700Bold' },
  title: { fontSize: 17, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
  message: { fontSize: 14, textAlign: 'center', marginTop: 6, fontFamily: 'BricolageGrotesque_400Regular' },
  action: { marginTop: 20, width: '100%' },
});
