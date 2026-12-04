// Rider Navigation — the active ride, Foodpanda-style timeline.
// One ride at a time: this screen only ever shows the single active ride
// (or the ride passed in rideId). The rider can cancel it here; cancelling
// frees the delivery for another rider. Live location comes from the
// RIDER'S PHONE: "Share my location" posts the device coordinates to the
// backend, which the customer sees on their tracking screen.
// NOTE: expo-location is not yet a dependency — the location button is
// wired to navigator.geolocation on web and reports honestly when no
// location provider is available on native. The coordinator adds
// expo-location (or the native GPS read) as a follow-up; see report.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import { EmptyState } from '../../src/components/common/EmptyState';
import { AppButton } from '../../src/components/common/AppButton';
import {
  advanceRide,
  cancelRide,
  getActiveRide,
  listRides,
  postRideLocation,
  type RiderRide,
} from '../../src/services/riderService';
import { clearSession } from '../../src/api/client';

const STR = {
  title: { en: 'Navigation', ur: 'نیویگیشن' },
  noRide: { en: 'No active ride', ur: 'کوئی جاری رائیڈ نہیں ہے' },
  noRideBody: { en: 'Accept a ride from Home to see pickup and delivery details here.', ur: 'پک اپ اور ڈیلیوری کی تفصیلات دیکھنے کے لیے ہوم سے رائیڈ قبول کریں۔' },
  goHome: { en: 'Go to Home', ur: 'ہوم پر جائیں' },
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  deliverTo: { en: 'Deliver to', ur: 'ڈیلیور کریں' },
  customer: { en: 'Customer', ur: 'گاہک' },
  callCustomer: { en: 'Call customer', ur: 'گاہک کو کال کریں' },
  chatCustomer: { en: 'Chat with customer', ur: 'گاہک سے بات کریں' },
  openMaps: { en: 'Open in Maps', ur: 'میپ میں کھولیں' },
  shareLocation: { en: 'Share my live location', ur: 'اپنی لائیو لوکیشن شیئر کریں' },
  locationShared: { en: 'Location shared with the customer.', ur: 'لوکیشن گاہک کے ساتھ شیئر کر دی گئی۔' },
  locationUnavailable: { en: 'Live location is not available on this device yet.', ur: 'اس ڈیوائس پر لائیو لوکیشن ابھی دستیاب نہیں ہے۔' },
  pickedUp: { en: 'Mark picked up', ur: 'پک اپ نشان زد کریں' },
  delivered: { en: 'Mark delivered', ur: 'ڈیلیور نشان زد کریں' },
  cancelRide: { en: 'Cancel ride', ur: 'رائیڈ منسوخ کریں' },
  cancelConfirm: { en: 'Cancel this ride? Another rider will be able to take it.', ur: 'یہ رائیڈ منسوخ کریں؟ کوئی اور رائیڈر اسے لے سکے گا۔' },
  cash: { en: 'Collect cash on delivery', ur: 'کیش آن ڈیلیوری وصول کریں' },
  failedLoad: { en: 'The ride could not be loaded.', ur: 'رائیڈ لوڈ نہیں ہو سکی۔' },
  stepAccepted: { en: 'Ride accepted', ur: 'رائیڈ قبول کر لی گئی' },
  stepPickedUp: { en: 'Order picked up', ur: 'آرڈر پک کر لیا گیا' },
  stepDelivered: { en: 'Order delivered', ur: 'آرڈر ڈیلیور کر دیا گیا' },
};

const FLOW: Array<'accepted' | 'picked_up' | 'delivered'> = ['accepted', 'picked_up', 'delivered'];

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderNavigationScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ rideId?: string }>();
  const rideId = Array.isArray(params.rideId) ? params.rideId[0] : params.rideId;
  const [ride, setRide] = useState<RiderRide | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      if (rideId) {
        const rides = await listRides();
        setRide(rides.find((r) => r.id === rideId) ?? (await getActiveRide()));
      } else {
        setRide(await getActiveRide());
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [rideId, t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const advance = useCallback(async (status: 'picked_up' | 'delivered') => {
    if (!ride || busy) return;
    setBusy(true);
    try {
      setRide(await advanceRide(ride.id, status));
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusy(false);
    }
  }, [ride, busy, t]);

  const cancel = useCallback(async () => {
    if (!ride || busy) return;
    setBusy(true);
    try {
      await cancelRide(ride.id);
      setRide(null);
      router.replace('/(rider)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusy(false);
    }
  }, [ride, busy, t]);

  const shareLocation = useCallback(async () => {
    if (!ride) return;
    setNotice(null);
    setError(null);
    // Web: browser geolocation. Native: expo-location is not installed yet
    // (see file header) — report honestly instead of faking coordinates.
    try {
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void postRideLocation(ride.id, pos.coords.latitude, pos.coords.longitude)
              .then(() => setNotice(t(STR.locationShared)))
              .catch((e) => setError(e instanceof Error ? e.message : t(STR.failedLoad)));
          },
          () => setError(t(STR.locationUnavailable)),
          { timeout: 10000 },
        );
      } else {
        setError(t(STR.locationUnavailable));
      }
    } catch {
      setError(t(STR.locationUnavailable));
    }
  }, [ride, t]);

  const openMaps = useCallback(() => {
    if (!ride?.delivery_address) return;
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ride.delivery_address)}`);
  }, [ride]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  if (!ride) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>{t(STR.title)}</Text>
        <EmptyState title={t(STR.noRide)} message={t(STR.noRideBody)} />
        <AppButton label={t(STR.goHome)} onPress={() => router.replace('/(rider)/home')} />
      </ScrollView>
    );
  }

  const stepIndex = FLOW.indexOf(ride.status === 'cancelled' ? 'accepted' : ride.status);
  const isActive = ride.status === 'accepted' || ride.status === 'picked_up';

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.primary} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {notice ? (
        <View style={{ backgroundColor: c.accentTint, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.accentText }}>{notice}</Text>
        </View>
      ) : null}
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>{t(STR.title)}</Text>

      {/* Foodpanda-style timeline: accepted -> picked up -> delivered. */}
      <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
        {FLOW.map((step, i) => {
          const done = i <= stepIndex && ride.status !== 'cancelled';
          const label = step === 'accepted' ? t(STR.stepAccepted) : step === 'picked_up' ? t(STR.stepPickedUp) : t(STR.stepDelivered);
          return (
            <View key={step} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
              <View
                style={{
                  width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: done ? c.primary : c.border,
                }}
              >
                <Ionicons name={done ? 'checkmark' : 'ellipse-outline'} size={16} color={c.surface} />
              </View>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: done ? c.text : c.textMuted, marginLeft: 12 }}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
          Rs {ride.total_amount}
          {ride.payment_method === 'cod' ? ` · ${t(STR.cash)}` : ''}
        </Text>
        {ride.pickup_address ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 10 }}>
            {t(STR.pickup)}: {ride.pickup_address}
          </Text>
        ) : null}
        {ride.delivery_address ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text, marginTop: 4 }}>
            {t(STR.deliverTo)}: {ride.delivery_address}
          </Text>
        ) : null}
        {ride.customer_name ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8 }}>
            {t(STR.customer)}: {ride.customer_name}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
          {ride.customer_phone ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(`tel:${ride.customer_phone}`)}
              style={{ flex: 1, height: 48, borderRadius: 999, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.surface }}>{t(STR.callCustomer)}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => router.push({ pathname: '/(rider)/chat', params: { rideId: ride.id } })}
            style={{ flex: 1, height: 48, borderRadius: 999, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.primaryDeep }}>{t(STR.chatCustomer)}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={openMaps} style={{ marginTop: 12, alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.accentText }}>{t(STR.openMaps)} →</Text>
        </TouchableOpacity>
      </View>

      {isActive ? (
        <View style={{ gap: 12, marginTop: 16 }}>
          <AppButton label={t(STR.shareLocation)} variant="outline" onPress={() => void shareLocation()} />
          {ride.status === 'accepted' ? (
            <AppButton label={t(STR.pickedUp)} onPress={() => void advance('picked_up')} loading={busy} />
          ) : (
            <AppButton label={t(STR.delivered)} variant="red" onPress={() => void advance('delivered')} loading={busy} />
          )}
          <AppButton label={t(STR.cancelRide)} variant="danger" onPress={() => void cancel()} loading={busy} />
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: 'center' }}>
            {t(STR.cancelConfirm)}
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}
