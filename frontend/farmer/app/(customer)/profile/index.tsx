// Customer profile tab: identity card, verification banner, grouped menu.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { colors } from '../../../src/theme/colors';
import { gradientBackground } from '../../../src/theme/gradient';
import { darkColors, useDarkMode } from '../../../src/theme/darkMode';
import { friendlyErrorMessage } from '../../../src/components/common/ErrorPopup';
import { getProfile, logout, type CustomerProfile } from '../../../src/services/customer/accountService';
import { clearSession } from '../../../src/api/client';

interface MenuItem {
  label: string;
  hint: string;
  route: string;
}

const ACCOUNT: MenuItem[] = [
  { label: 'Addresses', hint: 'Delivery addresses', route: '/(customer)/profile/addresses' },
  { label: 'Payments', hint: 'Payment history and outstanding dues', route: '/(customer)/profile/payments' },
  { label: 'Complaints', hint: 'File a complaint', route: '/(customer)/profile/complaints' },
  { label: 'Verification', hint: 'Account verification', route: '/(customer)/verification' },
  { label: 'Permanent customer', hint: 'Monthly subscription', route: '/(customer)/permanent' },
];

const SETTINGS: MenuItem[] = [
  { label: 'Notifications', hint: 'Order updates', route: '/(customer)/profile/notifications' },
  { label: 'Language', hint: 'English', route: '/(customer)/profile/language' },
  { label: 'Security', hint: 'Password and account protection', route: '/(customer)/profile/security' },
  { label: 'Dark Mode', hint: 'Profile screens appearance', route: '/(customer)/profile/appearance' },
];

const SUPPORT: MenuItem[] = [
  { label: 'Help center', hint: 'Get help with your account', route: '/(customer)/profile/complaints' },
  { label: 'Report a bug', hint: 'Tell us about a problem', route: '/(customer)/profile/complaints' },
];

function statusLabel(status: string): string {
  switch (status) {
    case 'approved': return 'Verified';
    case 'rejected': return 'Rejected';
    case 'submitted': return 'Submitted';
    case 'in_review': return 'Under review';
    default: return 'Pending verification';
  }
}

function statusColor(status: string): string {
  switch (status) {
    case 'approved': return colors.successTint;
    case 'rejected': return colors.dangerTint;
    default: return colors.amber;
  }
}


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function CustomerProfileScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [dark] = useDarkMode();

  const load = useCallback(async () => {
    try {
      setProfile(await getProfile());
    } catch (e) {
      // 401: the global B2C handler is not registered for these calls, so
      // redirect here instead of rendering the placeholder profile.
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      Alert.alert('Error', friendlyErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          try { await logout(); } catch { /* stateless anyway */ }
          await clearSession();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const name = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ') || 'Customer';
  const status = profile?.verification_status || 'pending';
  const verified = status === 'approved';

  const renderGroup = (title: string, items: MenuItem[]) => (
    <View key={title} style={styles.group}>
      <Text style={[styles.groupTitle, dark && { color: darkColors.text }]}>{title}</Text>
      <Card style={[styles.groupCard, dark && { backgroundColor: darkColors.surface }]}>
        {items.map((item, i) => (
          <Pressable
            key={item.route + item.label}
            style={[styles.menuRow, i < items.length - 1 && styles.menuDivider, dark && { borderBottomColor: darkColors.border }]}
            onPress={() => router.push(item.route as never)}
          >
            <View>
              <Text style={[styles.menuLabel, dark && { color: darkColors.text }]}>{item.label}</Text>
              <Text style={[styles.menuHint, dark && { color: darkColors.muted }]}>{item.hint}</Text>
            </View>
            <Text style={[styles.chevron, dark && { color: darkColors.muted }]}>›</Text>
          </Pressable>
        ))}
      </Card>
    </View>
  );

  return (
    <Screen title="Profile" subtitle="ApnaDairy" backgroundColor={dark ? darkColors.background : undefined}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={colors.forest} /></View>
      ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <Card style={[styles.headerCard, gradientBackground]}>
              <View style={styles.identityRow}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
                </View>
                <View style={styles.identityText}>
                  <Text style={styles.name}>{name}</Text>
                  <Text style={styles.sub}>{profile?.phone || ''}</Text>
                  <Text style={styles.sub}>{profile?.email || ''}</Text>
                </View>
              </View>
              {verified && (
                <View style={styles.verifiedPill}>
                  <Text style={styles.verifiedPillText}>✓ Verified</Text>
                </View>
              )}
              <View style={[styles.banner, { borderColor: statusColor(status) }]}>
                <Text style={[styles.bannerText, { color: statusColor(status) }]}>
                  {statusLabel(status)}
                </Text>
                {!verified && (
                  <Pressable onPress={() => router.push('/(customer)/verification' as never)}>
                    <Text style={styles.bannerLink}>Complete verification</Text>
                  </Pressable>
                )}
              </View>
            </Card>

            {renderGroup('Account', ACCOUNT)}
            {renderGroup('Settings & Preferences', SETTINGS)}
            {renderGroup('Support', SUPPORT)}

            <Pressable
              style={[styles.logoutRow, dark && { backgroundColor: darkColors.surface }]}
              onPress={handleLogout}
            >
              <Text style={[styles.logoutLabel, dark && { color: darkColors.dangerText }]}>Logout</Text>
            </Pressable>
          </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  bodyWrap: { flex: 1, marginHorizontal: -20, paddingHorizontal: 20 },
  scroll: { paddingBottom: 32 },
  headerCard: { marginBottom: 4 },
  identityRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: colors.ivory,
    alignItems: 'center', justifyContent: 'center', marginRight: 16,
  },
  avatarText: { color: colors.forest, fontSize: 26, fontFamily: 'BricolageGrotesque_700Bold' },
  identityText: { flex: 1 },
  name: { fontSize: 20, color: colors.ivory, fontFamily: 'BricolageGrotesque_700Bold' },
  sub: { fontSize: 14, color: colors.chatTint, marginTop: 2 },
  verifiedPill: {
    alignSelf: 'flex-start', marginTop: 12, backgroundColor: colors.verifiedBlue,
    borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5,
  },
  verifiedPillText: { color: colors.ivory, fontSize: 13, fontWeight: '700' },
  banner: {
    marginTop: 12, borderWidth: 1.5, borderRadius: 12, padding: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  bannerText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
  bannerLink: { fontSize: 14, fontWeight: '600', color: colors.ivory, textDecorationLine: 'underline' },
  group: { marginTop: 20 },
  groupTitle: {
    fontSize: 15, color: colors.sage, fontFamily: 'BricolageGrotesque_700Bold',
    marginBottom: 8, marginLeft: 4,
  },
  groupCard: { paddingVertical: 0, paddingHorizontal: 16 },
  menuRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 14, minHeight: 56,
  },
  menuDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  menuLabel: { fontSize: 16, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  menuHint: { fontSize: 13, color: colors.sage, marginTop: 2 },
  chevron: { fontSize: 24, color: colors.sage },
  logoutRow: {
    backgroundColor: colors.ivory, borderRadius: 16, padding: 16, marginTop: 20,
    alignItems: 'center',
  },
  logoutLabel: { fontSize: 16, color: colors.danger, fontFamily: 'BricolageGrotesque_700Bold' },
});
