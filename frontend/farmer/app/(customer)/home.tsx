// Customer home screen — the landing tab after customer login/signup.
// Loads the real customer profile from the B2C backend (POST /api/v1/auth/me)
// and shows the account status with quick links to the main tabs.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Pressable, Alert } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { shouldRefetch } from '../../src/utils/focusCache';
import { Screen } from '../../src/components/common/Screen';
import { AppButton } from '../../src/components/common/AppButton';
import { Card } from '../../src/components/common/Card';
import { Logo } from '../../src/components/common/Logo';
import { colors } from '../../src/theme/colors';
import { getSession, clearSession } from '../../src/api/client';
import { getB2CBaseUrl } from '../../src/services/customerAuthService';

interface CustomerMe {
  user_id: string;
  customer_id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  role: string;
  verification_status: string;
}

/** Fetch the signed-in customer's profile from the real B2C backend. */
async function fetchCustomerMe(): Promise<CustomerMe> {
  const session = await getSession();
  if (!session || session.role !== 'customer') {
    throw new Error('Not signed in as a customer.');
  }
  const res = await fetch(`${getB2CBaseUrl()}/api/v1/auth/me`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (data as { detail?: unknown }).detail;
    throw new Error(typeof detail === 'string' ? detail : 'Could not load your profile.');
  }
  return data as CustomerMe;
}

const QUICK_LINKS = [
  { label: 'Marketplace', icon: 'storefront-outline', route: '/(customer)/marketplace' as const },
  { label: 'Cart', icon: 'cart-outline', route: '/(customer)/cart' as const },
  { label: 'Orders', icon: 'receipt-outline', route: '/(customer)/orders' as const },
  { label: 'Rider', icon: 'bicycle-outline', route: '/(customer)/rider' as const },
] as const;

export default function CustomerHomeScreen() {
  const router = useRouter();
  const [me, setMe] = useState<CustomerMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setMe(await fetchCustomerMe());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (shouldRefetch('customer-home')) load();
    }, [load])
  );

  const handleLogout = () => {
    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, log out',
        style: 'destructive',
        onPress: async () => {
          await clearSession();
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const displayName =
    [me?.first_name, me?.last_name].filter(Boolean).join(' ') || 'Customer';

  return (
    <Screen title="Home" subtitle="Welcome to ApnaDairy">
      <View style={styles.brand}>
        <Logo size={72} />
        <Text style={styles.brandName}>ApnaDairy</Text>
        <Text style={styles.brandTag}>Pure milk, delivered fresh</Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      ) : error || !me ? (
        <Card style={styles.card}>
          <Text style={styles.error}>{error ?? 'Something went wrong.'}</Text>
          <View style={styles.gap}>
            <AppButton label="Retry" onPress={load} />
          </View>
        </Card>
      ) : (
        <>
          <Card style={styles.card}>
            <Text style={styles.hello}>Hello, {displayName}!</Text>
            <Text style={styles.row}>Email: {me.email}</Text>
            {me.phone ? <Text style={styles.row}>Phone: {me.phone}</Text> : null}
            <Text style={styles.row}>
              Verification: {me.verification_status === 'verified' ? 'Verified' : 'Pending verification'}
            </Text>
          </Card>

          <View style={styles.quickGrid}>
            {QUICK_LINKS.map((link) => (
              <Pressable
                key={link.label}
                style={styles.quickItem}
                onPress={() => router.push(link.route)}
              >
                <Ionicons name={link.icon as any} size={28} color={colors.forest} />
                <Text style={styles.quickLabel}>{link.label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Pressable onPress={handleLogout} style={styles.linkRow}>
        <Text style={styles.link}>Log out</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', marginTop: 8, marginBottom: 8 },
  brandName: { fontSize: 26, fontFamily: 'BricolageGrotesque_700Bold', color: colors.forest, marginTop: 8 },
  brandTag: { fontSize: 14, color: colors.sage, marginTop: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  card: { marginTop: 12 },
  hello: { fontSize: 20, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  row: { fontSize: 15, color: colors.ink, marginTop: 6 },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  gap: { marginTop: 12 },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 16,
    gap: 12,
  },
  quickItem: {
    flex: 1,
    minWidth: '45%',
    alignItems: 'center',
    backgroundColor: colors.ivory,
    borderRadius: 12,
    paddingVertical: 20,
    borderWidth: 1,
    borderColor: colors.line,
  },
  quickLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 8,
  },
  linkRow: { alignItems: 'center', marginTop: 24 },
  link: { color: colors.forest, fontWeight: '700', fontSize: 15 },
});
