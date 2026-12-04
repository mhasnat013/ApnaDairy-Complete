// SectionHeader — feed section title + optional "see all" action.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';

interface Props {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: 20, marginTop: 16, marginBottom: 8,
    },
    title: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    // v3: the "See all ›" action is the video's red accent, like the
    // "Top picks >" header in the reference frames.
    action: { fontSize: 14, color: c.crimson, fontFamily: 'BricolageGrotesque_600SemiBold' },
  });

// FIX: non-string title/actionLabel crash <Text>. Coerce to strings.
/** "Featured" ... "See all ›" row. Callers pass already-translated strings. */
export function SectionHeader({ title, actionLabel, onAction }: Props) {
  const { colors: c } = useTheme();
  const s = makeStyles(c);
  const titleText = typeof title === 'string' ? title : '';
  const actionText = typeof actionLabel === 'string' ? actionLabel : '';
  return (
    <View style={s.row}>
      <Text style={s.title}>{titleText}</Text>
      {actionText && onAction ? (
        <Pressable onPress={onAction}>
          <Text style={s.action}>{actionText} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
