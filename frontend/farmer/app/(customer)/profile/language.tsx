// Language settings: the app is English-only by a hard rule, so English
// is the only option and it is always selected.
import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { darkColors, useDarkMode } from '../../../src/theme/darkMode';

export default function LanguageScreen() {
  const [dark] = useDarkMode();

  return (
    <Screen title="Language" subtitle="App language">
      <View style={[styles.bodyWrap, dark && { backgroundColor: darkColors.background }]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <Card style={[styles.card, dark && { backgroundColor: darkColors.surface }]}>
            <View style={styles.row}>
              <View>
                <Text style={[styles.label, dark && { color: darkColors.text }]}>English</Text>
                <Text style={[styles.hint, dark && { color: darkColors.muted }]}>Default language</Text>
              </View>
              <Text style={styles.check}>✓</Text>
            </View>
          </Card>
          <Text style={[styles.note, dark && { color: darkColors.muted }]}>
            ApnaDairy is available in English.
          </Text>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  scroll: { paddingBottom: 32, paddingTop: 4 },
  card: { marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  hint: { fontSize: 13, color: colors.sage, marginTop: 2 },
  check: { fontSize: 22, color: colors.success, fontWeight: '700' },
  note: { fontSize: 14, color: colors.sage, lineHeight: 20, marginTop: 4, marginLeft: 4 },
});
