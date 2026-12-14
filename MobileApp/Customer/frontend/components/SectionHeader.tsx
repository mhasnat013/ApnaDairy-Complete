// SectionHeader — feed section title + optional "see all" action.
// v4: amber accent bar beside the title (amber is the secondary
// accent; red is reserved for discount/CTA), an optional subtitle
// line (e.g. item count), and "See all" as an amber pill — a
// colourful button with depth, not a plain text link.
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';

interface Props {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingHorizontal: 20, marginTop: 20, marginBottom: 8, gap: 12,
    },
    titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    // Amber accent bar — the v4 secondary colour marking each section.
    accentBar: { width: 4, height: 22, borderRadius: 2, backgroundColor: c.accent, marginTop: 2 },
    titleCol: { flex: 1, minWidth: 0 },
    title: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    subtitle: { fontSize: 12, color: c.textMuted, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
    // v4: "See all ›" is a rectangular amber button with depth (dark
    // forest text on amber reads in both modes; the button's bottom
    // edge gives depth). THEME 2026-12-09: radius 8, never pill.
    action: {
      backgroundColor: c.accent,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderBottomWidth: 3,
      borderBottomColor: c.accentText,
    },
    actionText: { fontSize: 13, color: c.primaryDeep, fontFamily: 'BricolageGrotesque_700Bold' },
  });

// FIX: non-string title/actionLabel crash <Text>. Coerce to strings.
/** "Featured" ... "See all ›" row. Callers pass already-translated strings. */
export function SectionHeader({ title, subtitle, actionLabel, onAction }: Props) {
  const { colors: c } = useTheme();
  const s = makeStyles(c);
  const titleText = typeof title === 'string' ? title : '';
  const actionText = typeof actionLabel === 'string' ? actionLabel : '';
  const subtitleText = typeof subtitle === 'string' ? subtitle : '';
  return (
    <View style={s.row}>
      <View style={s.titleWrap}>
        <View style={s.accentBar} />
        <View style={s.titleCol}>
          <Text style={s.title}>{titleText}</Text>
          {subtitleText ? <Text style={s.subtitle}>{subtitleText}</Text> : null}
        </View>
      </View>
      {actionText && onAction ? (
        <Pressable onPress={onAction} style={s.action}>
          <Text style={s.actionText}>{actionText} ›</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
