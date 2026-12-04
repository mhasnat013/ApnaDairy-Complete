// Rider Navigation — the active ride, Foodpanda-style timeline.
// One ride at a time: this screen only ever shows the single active ride
// (or the ride passed in rideId). The rider can cancel it here; cancelling
// frees the delivery for another rider. Live location comes from the
// RIDER'S PHONE automatically while a ride is active (riderLocationService
// watches GPS and POSTs each fresh fix; the customer sees it on their
// tracking screen). The rider's own ride state is polled every 10s while
// this screen is focused; no Realtime subscription (see LEDGER-frontend.md).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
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
  type RiderRide,
} from '../../src/services/riderService';
import {
  startLiveLocation,
  stopLiveLocation,
  type LiveLocationState,
} from '../../src/services/riderLocationService';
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
  liveSharing: { en: 'Sharing live location', ur: 'لائیو لوکیشن شیئر ہو رہی ہے' },
  liveStarting: { en: 'Starting live location…', ur: 'لائیو لوکیشن شروع ہو رہی ہے…' },
  liveUnavailable: { en: 'Live location unavailable', ur: 'لائیو لوکیشن دستیاب نہیں ہے' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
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
  const [liveState, setLiveState] = useState<LiveLocationState>('idle');
  const [liveReason, setLiveReason] = useState<string | null>(null);
  const [lastSharedAt, setLastSharedAt] = useState<Date | null>(null);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setError(null);
      if (rideId) {
        const rides = await listRides();
        setRide(rides.find((r) => r.id === rideId) ?? (await getActiveRide()));
      } else {
        setRide(await getActiveRide());
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      // Silent (poll) failures must not pop an error over the live screen.
      if (!silent) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [rideId, t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // Keep the rider's own ride state fresh while this screen is focused:
  // poll getActiveRide every 10s. Stops on blur/unmount, and stops
  // polling once the ride reaches a terminal state (delivered/cancelled).
  const rideRef = useRef<RiderRide | null>(null);
  rideRef.current = ride;
  useFocusEffect(
    useCallback(() => {
      const tick = () => {
        const r = rideRef.current;
        if (r && (r.status === 'delivered' || r.status === 'cancelled')) return;
        void load(true);
      };
      const id = setInterval(tick, 10_000);
      return () => clearInterval(id);
    }, [load]),
  );

  const startSharing = useCallback((id: string) => {
    setLiveState('starting');
    setLiveReason(null);
    void startLiveLocation(id, {
      onSharing: (at) => {
        setLiveState('sharing');
        setLiveReason(null);
        setLastSharedAt(at);
      },
      onUnavailable: (reason) => {
        setLiveState('unavailable');
        setLiveReason(reason);
      },
    });
  }, []);

  // Automatic live location while an active ride is shown: start the GPS
  // watcher when the screen is focused with an active ride, stop it when
  // the ride ends (delivered/cancelled), when the screen loses focus, or
  // on unmount. No manual button — sharing is part of the active ride.
  const rideIdForLive = ride?.id;
  const rideStatusForLive = ride?.status;
  useFocusEffect(
    useCallback(() => {
      if (!rideIdForLive || (rideStatusForLive !== 'accepted' && rideStatusForLive !== 'picked_up')) {
        return () => { stopLiveLocation(); };
      }
      startSharing(rideIdForLive);
      return () => { stopLiveLocation(); };
    }, [rideIdForLive, rideStatusForLive, startSharing]),
  );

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
      stopLiveLocation();
      setRide(null);
      router.replace('/(rider)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusy(false);
    }
  }, [ride, busy, t]);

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

      {/* Live location status (automatic while the ride is active). */}
      {isActive ? (
        <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 10, height: 10, borderRadius: 5, marginRight: 10,
                backgroundColor: liveState === 'sharing' ? c.primary : liveState === 'unavailable' ? c.crimson : c.textMuted,
              }}
            />
            <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text }}>
              {liveState === 'sharing'
                ? `${t(STR.liveSharing)}${lastSharedAt ? ` · ${lastSharedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                : liveState === 'unavailable'
                  ? `${t(STR.liveUnavailable)}${liveReason ? ` — ${liveReason}` : ''}`
                  : t(STR.liveStarting)}
            </Text>
            {liveState === 'unavailable' && ride ? (
              <TouchableOpacity
                onPress={() => startSharing(ride.id)}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: c.accent }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: c.primaryDeep }}>{t(STR.tryAgain)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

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
