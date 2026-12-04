// Account security: change password + read-only account protection rows.
// No new backend. Change password reuses the existing reset flow:
// customers use the auth forgot-password flow, farmers use their existing
// change-password screen (role=farmer param from the farmer Profile tab).
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { darkColors, useDarkMode } from '../../../src/theme/darkMode';
import { friendlyErrorMessage } from '../../../src/components/common/ErrorPopup';
import { getProfile } from '../../../src/services/customer/accountService';
import { getProfile as getFarmerProfile } from '../../../src/services/farmerService';
import { clearSession } from '../../../src/api/client';


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function farmerStatusLabel(status: string): string {
  if (status === 'APPROVED') return 'Verified farmer';
  if (status === 'REJECTED') return 'Verification rejected';
  if (status === 'SUBMITTED' || status === 'PENDING') return 'Verification in review';
  return 'Verification incomplete';
}

export default function SecurityScreen() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const isFarmer = role === 'farmer';
  const [dark] = useDarkMode();
  const [status, setStatus] = useState<string | null>(null);
  const [signedInAs, setSignedInAs] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      if (isFarmer) {
        const f = await getFarmerProfile();
        setStatus(farmerStatusLabel(f.verificationStatus));
        setSignedInAs(f.phone || null);
      } else {
        const p = await getProfile();
        setStatus(p.verification_status || 'pending');
        setSignedInAs(p.email || p.phone || null);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      Alert.alert('Error', friendlyErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [isFarmer]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const changePasswordRoute = isFarmer ? '/profile/change-password' : '/(auth)/forgot-password';

  return (
    <Screen title="Security" subtitle="Password and account protection">
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.forest} /></View>
      ) : (
        <View style={[styles.bodyWrap, dark && { backgroundColor: darkColors.background }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <Card style={[styles.card, dark && { backgroundColor: darkColors.surface }]}>
              <Pressable style={styles.row} onPress={() => router.push(changePasswordRoute as never)}>
                <View>
                  <Text style={[styles.label, dark && { color: darkColors.text }]}>Change password</Text>
                  <Text style={[styles.hint, dark && { color: darkColors.muted }]}>
                    {isFarmer ? 'Update your account password' : 'Reset your password by email'}
                  </Text>
                </View>
                <Text style={[styles.chevron, dark && { color: darkColors.muted }]}>›</Text>
              </Pressable>
            </Card>

            <Card style={[styles.card, dark && { backgroundColor: darkColors.surface }]}>
              <View style={[styles.row, styles.divider, dark && { borderBottomColor: darkColors.border }]}>
                <Text style={[styles.label, dark && { color: darkColors.text }]}>Verification status</Text>
                <Text style={[styles.value, dark && { color: darkColors.muted }]}>{status || '—'}</Text>
              </View>
              <View style={styles.row}>
                <Text style={[styles.label, dark && { color: darkColors.text }]}>Signed in as</Text>
                <Text style={[styles.value, dark && { color: darkColors.muted }]}>{signedInAs || '—'}</Text>
              </View>
            </Card>

            <Card style={[styles.card, dark && { backgroundColor: darkColors.surface }]}>
              <View style={styles.row}>
                <Text style={[styles.label, dark && { color: darkColors.text }]}>Login protection</Text>
                <Text style={[styles.value, dark && { color: darkColors.muted }]}>Password protected</Text>
              </View>
            </Card>

            <Text style={[styles.note, dark && { color: darkColors.muted }]}>
              Keep your password private. ApnaDairy will never ask for it.
            </Text>
          </ScrollView>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  scroll: { paddingBottom: 32, paddingTop: 4 },
  card: { marginBottom: 12, paddingVertical: 0, paddingHorizontal: 16 },
  row: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 14, minHeight: 56,
  },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  label: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  hint: { fontSize: 13, color: colors.sage, marginTop: 2 },
  value: { fontSize: 14, color: colors.sage, textTransform: 'capitalize' },
  chevron: { fontSize: 24, color: colors.sage },
  note: { fontSize: 14, color: colors.sage, lineHeight: 20, marginTop: 4, marginLeft: 4 },
});
