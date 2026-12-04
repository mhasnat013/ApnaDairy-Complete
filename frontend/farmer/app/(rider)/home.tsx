// Rider Home — available rides + current ride, go-online/offline.
// inDrive-style: the rider sees unassigned deliveries and accepts one.
// ONE active ride at a time is enforced server-side (accept returns 409
// while another ride is active); the screen never invents rides — empty
// states until the backend returns real rows.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import { EmptyState } from '../../src/components/common/EmptyState';
import { AppButton } from '../../src/components/common/AppButton';
import { RideCard } from '../../src/components/rider/RideCard';
import {
  acceptRide,
  getActiveRide,
  getRiderMe,
  listAvailableRides,
  type AvailableRide,
  type RiderRide,
} from '../../src/services/riderService';
import { clearSession } from '../../src/api/client';

const STR = {
  title: { en: 'Rider Home', ur: 'رائیڈر ہوم' },
  online: { en: 'Online', ur: 'آن لائن' },
  offline: { en: 'Offline', ur: 'آف لائن' },
  onlineHint: { en: 'You can receive new rides.', ur: 'آپ نئی رائیڈز حاصل کر سکتے ہیں۔' },
  offlineHint: { en: 'You will not receive new rides.', ur: 'آپ کو نئی رائیڈز نہیں ملیں گی۔' },
  currentRide: { en: 'Current ride', ur: 'موجودہ رائیڈ' },
  available: { en: 'Available rides', ur: 'دستیاب رائیڈز' },
  noRides: { en: 'No rides available', ur: 'کوئی رائیڈ دستیاب نہیں ہے' },
  noRidesBody: { en: 'New delivery requests will appear here when managers dispatch orders.', ur: 'مینجرز کے آرڈر بھیجنے پر نئی ڈیلیوری کی درخواستیں یہاں نظر آئیں گی۔' },
  notVerified: { en: 'Verification pending', ur: 'تصدیق زیر التوا ہے' },
  notVerifiedBody: { en: 'Your documents are under review. You can go online after approval.', ur: 'آپ کے دستاویزات کا جائزہ لیا جا رہا ہے۔ منظوری کے بعد آپ آن لائن جا سکیں گے۔' },
  completeOnboarding: { en: 'Complete onboarding', ur: 'آن بورڈنگ مکمل کریں' },
  failedLoad: { en: 'Rides could not be loaded.', ur: 'رائیڈز لوڈ نہیں ہو سکیں۔' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderHomeScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [online, setOnline] = useState(false);
  const [verified, setVerified] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [active, setActive] = useState<RiderRide | null>(null);
  const [available, setAvailable] = useState<AvailableRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const me = await getRiderMe();
      setOnboarded(me.rider_profile !== null);
      setVerified(me.verification_status === 'approved');
      if (me.rider_profile && me.verification_status === 'approved') {
        const [act, list] = await Promise.all([getActiveRide(), listAvailableRides()]);
        setActive(act);
        // While one ride is active, no new offers are shown (one at a time).
        setAvailable(act ? [] : list);
      } else {
        setActive(null);
        setAvailable([]);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const onAccept = useCallback(async (deliveryId: string) => {
    if (accepting) return;
    setAccepting(true);
    try {
      const ride = await acceptRide(deliveryId);
      setActive(ride);
      setAvailable([]);
      router.push({ pathname: '/(rider)/navigation', params: { rideId: ride.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setAccepting(false);
    }
  }, [accepting, t]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, backgroundColor: c.band, borderWidth: 1, borderColor: c.border, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
          {t(STR.title)}
        </Text>
        <TouchableOpacity
          onPress={() => router.push('/(rider)/notifications')}
          accessibilityRole="button"
          accessibilityLabel={t(STR.notifications)}
          hitSlop={12}
        >
          <Ionicons name="notifications-outline" size={26} color={c.text} />
        </TouchableOpacity>
      </View>

      {!onboarded ? (
        <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
            {t(STR.notVerified)}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 6 }}>
            {t(STR.notVerifiedBody)}
          </Text>
          <View style={{ marginTop: 14 }}>
            <AppButton label={t(STR.completeOnboarding)} onPress={() => router.push('/(rider)/onboarding')} />
          </View>
        </View>
      ) : (
        <>
          <View
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
              borderRadius: 20, padding: 16, marginTop: 12,
            }}
          >
            <View>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
                {online ? t(STR.online) : t(STR.offline)}
              </Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                {online ? t(STR.onlineHint) : t(STR.offlineHint)}
              </Text>
            </View>
            <Switch
              value={online}
              onValueChange={(v) => setOnline(v)}
              disabled={!verified}
              trackColor={{ false: c.border, true: c.primary }}
              thumbColor={c.surface}
            />
          </View>
          {!verified ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 12 }}>
              {t(STR.notVerifiedBody)}
            </Text>
          ) : null}
        </>
      )}

      {active ? (
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, marginBottom: 10 }}>
            {t(STR.currentRide)}
          </Text>
          <RideCard
            item={active}
            actionLabel="open"
            onAction={() => router.push({ pathname: '/(rider)/navigation', params: { rideId: active.id } })}
          />
        </View>
      ) : null}

      {verified && online && !active ? (
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, marginBottom: 10 }}>
            {t(STR.available)}
          </Text>
          {available.length === 0 ? (
            <EmptyState title={t(STR.noRides)} message={t(STR.noRidesBody)} />
          ) : (
            available.map((ride) => (
              <RideCard
                key={ride.delivery_id}
                item={ride}
                actionLabel="accept"
                onAction={() => void onAccept(ride.delivery_id)}
              />
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}
