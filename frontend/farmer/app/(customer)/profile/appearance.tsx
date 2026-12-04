// Appearance settings: Dark Mode toggle for the Profile screens only.
// The preference is persisted in expo-secure-store via src/theme/darkMode
// and read back by the profile group screens on focus.
import React from 'react';
import { View, Text, StyleSheet, ScrollView, Switch } from 'react-native';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { darkColors, useDarkMode } from '../../../src/theme/darkMode';

export default function AppearanceScreen() {
  const [dark, setDark] = useDarkMode();

  return (
    <Screen title="Appearance" subtitle="Profile screens" backgroundColor={dark ? darkColors.background : undefined}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <Card style={[styles.card, dark && { backgroundColor: darkColors.surface }]}>
            <View style={styles.row}>
              <View style={styles.info}>
                <Text style={[styles.label, dark && { color: darkColors.text }]}>Dark Mode</Text>
                <Text style={[styles.hint, dark && { color: darkColors.muted }]}>
                  Dark background on the Profile screens
                </Text>
              </View>
              <Switch
                value={dark}
                onValueChange={setDark}
                trackColor={{ false: colors.line, true: colors.success }}
                thumbColor={colors.ivory}
              />
            </View>
          </Card>
          <Text style={[styles.note, dark && { color: darkColors.muted }]}>
            Dark Mode applies to the Profile screens only. The rest of the app keeps the light theme.
          </Text>
        </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  scroll: { paddingBottom: 32, paddingTop: 4 },
  card: { marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  info: { flex: 1, marginRight: 12 },
  label: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  hint: { fontSize: 13, color: colors.sage, marginTop: 2 },
  note: { fontSize: 14, color: colors.sage, lineHeight: 20, marginTop: 4, marginLeft: 4 },
});
