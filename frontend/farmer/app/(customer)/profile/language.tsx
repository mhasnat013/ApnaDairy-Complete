// Language settings: English (default) / Urdu. Switching applies app-wide
// immediately via LanguageContext and persists in expo-secure-store.
import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage, type LangEntry, type Language } from '../../../src/i18n/LanguageContext';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const STR: Record<string, LangEntry> = {
  title: { en: 'Language', ur: 'زبان' },
  subtitle: { en: 'App language', ur: 'ایپ کی زبان' },
  englishHint: { en: 'Default language', ur: 'پہلے سے منتخب زبان' },
  urduHint: { en: 'Full Urdu translation', ur: 'مکمل اردو ترجمہ' },
  note: {
    en: 'ApnaDairy is available in English and Urdu. Your choice applies everywhere right away.',
    ur: 'اپنا ڈیری انگریزی اور اردو میں دستیاب ہے۔ آپ کا انتخاب فوراً ہر جگہ لاگو ہو جاتا ہے۔',
  },
};

const OPTIONS: Array<{ lang: Language; label: string; hint: LangEntry }> = [
  { lang: 'en', label: 'English', hint: STR.englishHint },
  { lang: 'ur', label: 'اردو', hint: STR.urduHint },
];

export default function LanguageScreen() {
  const { colors: c } = useTheme();
  const { lang, setLang, t } = useLanguage();
  const styles = makeStyles(c);

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Card style={[styles.card, { backgroundColor: c.blueTint }]}>
          {OPTIONS.map((o, i) => {
            const selected = lang === o.lang;
            return (
              <Pressable
                key={o.lang}
                style={[styles.row, i < OPTIONS.length - 1 && !selected && styles.divider, selected && styles.rowSelected]}
                onPress={() => setLang(o.lang)}
              >
                <View>
                  <Text style={[styles.label, selected && styles.labelSelected]}>{o.label}</Text>
                  <Text style={[styles.hint, selected && styles.hintSelected]}>{t(o.hint)}</Text>
                </View>
                {selected && <Text style={styles.check}>✓</Text>}
              </Pressable>
            );
          })}
        </Card>
        <View style={styles.noteBox}>
          <Text style={styles.note}>{t(STR.note)}</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    scroll: { paddingBottom: 32, paddingTop: 4 },
    card: {
      marginBottom: 16, paddingVertical: 0, paddingHorizontal: 16,
      borderWidth: 1, borderColor: c.border,
      shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 }, elevation: 2,
    },
    row: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
      paddingVertical: 16, paddingHorizontal: 12, minHeight: 56,
    },
    // Selected language: yellow fill, ink text (both modes).
    rowSelected: { backgroundColor: c.fillYellow, borderRadius: 8 },
    divider: { borderBottomWidth: 1, borderBottomColor: c.border },
    label: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    labelSelected: { color: INK },
    hint: { fontSize: 13, color: c.textMuted, marginTop: 2 },
    hintSelected: { color: INK },
    check: { fontSize: 22, color: INK, fontWeight: '700' },
    noteBox: { backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.border, borderRadius: 16, padding: 14, marginTop: 12 },
    note: { fontSize: 14, color: c.yellowText, lineHeight: 20 },
  });
}
