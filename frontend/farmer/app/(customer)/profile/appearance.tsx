// Appearance settings: Dark Mode toggle for the whole app.
// The preference is persisted in expo-secure-store via ThemeContext
// (same 'apnadairy.dark_mode' key the v1 Profile-only flag used) and
// read back by the ThemeProvider on launch.
import React from 'react';
import { View, Text, StyleSheet, ScrollView, Switch } from 'react-native';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../../src/i18n/common';

const STR = {
  title: { en: 'Appearance', ur: 'ظاہری شکل' },
  subtitle: { en: 'Theme for the whole app', ur: 'پوری ایپ کے لیے تھیم' },
  darkHint: { en: 'Dark background across the whole app', ur: 'پوری ایپ میں گہرا پس منظر' },
  note: {
    en: 'Dark Mode applies to the whole app. Turn it off to return to the light theme.',
    ur: 'ڈارک موڈ پوری ایپ پر لاگو ہوتا ہے۔ ہلکی تھیم پر واپس جانے کے لیے اسے بند کر دیں۔',
  },
};

export default function AppearanceScreen() {
  const { colors, dark, setDark } = useTheme();
  const { t } = useLanguage();

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={colors.background}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <Card style={[styles.card, { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }]}>
            {/* Amber accent bar — the settings card opens on the secondary colour. */}
            <View style={{ backgroundColor: colors.accent, borderRadius: 4, height: 8, width: 64, marginBottom: 12 }} />
            <View style={styles.row}>
              <View style={styles.info}>
                <Text style={[styles.label, { color: colors.text }]}>{t(STR_COMMON.darkMode)}</Text>
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  {t(STR.darkHint)}
                </Text>
              </View>
              <Switch
                value={dark}
                onValueChange={setDark}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.white}
              />
            </View>
          </Card>
          <View style={[styles.noteBox, { backgroundColor: colors.accentTint, borderColor: colors.border }]}>
            <Text style={[styles.note, { color: colors.accentText }]}>
              {t(STR.note)}
            </Text>
          </View>
        </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  scroll: { paddingBottom: 32, paddingTop: 4 },
  card: {
    marginBottom: 16, paddingVertical: 16,
    shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 }, elevation: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56 },
  info: { flex: 1, marginRight: 12 },
  label: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
  hint: { fontSize: 13, marginTop: 2 },
  noteBox: { borderWidth: 1, borderRadius: 16, padding: 14, marginTop: 12 },
  note: { fontSize: 14, lineHeight: 20 },
});
