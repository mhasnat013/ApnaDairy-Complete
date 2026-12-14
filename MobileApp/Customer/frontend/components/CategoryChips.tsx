// CategoryChips — horizontal product-category filter chips.
// Labels render bilingual; onSelect still passes the English label so
// the caller's label -> DB enum map is unchanged.
import React from 'react';
import { ScrollView, Pressable, Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';

export const HOME_CATEGORIES = ['All', 'Milk', 'Desi Ghee', 'Cheese', 'Butter', 'Yogurt'] as const;

type ChipLabel = (typeof HOME_CATEGORIES)[number];

const STR: Record<ChipLabel, { en: string; ur: string }> = {
  All: { en: 'All', ur: 'سب' },
  Milk: { en: 'Milk', ur: 'دودھ' },
  'Desi Ghee': { en: 'Desi Ghee', ur: 'دیسی گھی' },
  Cheese: { en: 'Cheese', ur: 'پنیر' },
  Butter: { en: 'Butter', ur: 'مکھن' },
  Yogurt: { en: 'Yogurt', ur: 'دہی' },
};

interface Props {
  selected: string;
  onSelect: (category: string) => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { paddingHorizontal: 20, paddingVertical: 8, gap: 8 },
    chip: {
      backgroundColor: c.card, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12,
      borderWidth: 1, borderColor: c.border,
    },
    chipActive: { backgroundColor: c.primary, borderColor: c.secondary, borderWidth: 2 },
    label: { fontSize: 14, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
    labelActive: { color: c.onPrimary },
  });

/** Horizontally scrollable category filter chips. */
export function CategoryChips({ selected, onSelect }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {HOME_CATEGORIES.map((label) => {
        const active = label === selected;
        return (
          <Pressable
            key={label}
            onPress={() => onSelect(label)}
            style={[s.chip, active && s.chipActive]}
          >
            <Text style={[s.label, active && s.labelActive]}>{t(STR[label])}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
