// Rider Current — the rider's active ride: Foodpanda-style timeline,
// navigation, customer name/phone, cancel with reason. One ride at a
// time: this screen only ever shows the single active ride (or the ride
// passed in rideId). Delivery flow:
//   accepted -> picked_up -> on_the_way -> delivered
// Status steps go through POST /api/v1/rider/rides/{ride_id}/status
// (Part B contract); the customer sees each step on their tracking
// screen via its existing 5s polling. Delivered is confirmed with the
// customer's 4-digit delivery code — mandatory, like the pickup code. Cancel (with reason) is allowed only
// before pickup. Live location comes from the RIDER'S PHONE
// automatically while a ride is active (riderLocationService watches
// GPS and POSTs each fresh fix; the customer sees it on tracking).
// 2026-12-09 rules: timeline shows the full 5 steps incl. placed; once
// delivered/cancelled the customer card below is hidden (rider info ends
// on completion); the chat closes, see chat.tsx.
// The rider's own ride state is polled every 10s while this screen is
// focused; no Realtime subscription (see LEDGER-frontend.md).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import { AppButton } from '@shared/components/common/AppButton';
import {
  getActiveRide,
  listRides,
  liveDistanceKm,
  updateRideStatus,
  type RiderRide,
} from '@rider/services/riderService';
import {
  startLiveLocation,
  stopLiveLocation,
  type LiveLocationState,
} from '@rider/services/riderLocationService';
import { clearSession } from '@shared/api/client';
import { LiveMap } from '@shared/components/LiveMap';
import { RiderScreen, RiderHero, Gloss } from '@rider/components/RiderChrome';
import { CodBreakdown } from '@rider/components/CodBreakdown';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Current ride', ur: 'موجودہ رائیڈ' },
  noRide: { en: 'No active ride', ur: 'کوئی جاری رائیڈ نہیں ہے' },
  noRideBody: { en: 'Accept a ride from Dashboard to see pickup and delivery details here.', ur: 'پک اپ اور ڈیلیوری کی تفصیلات دیکھنے کے لیے ڈیش بورڈ سے رائیڈ قبول کریں۔' },
  goDashboard: { en: 'Go to Dashboard', ur: 'ڈیش بورڈ پر جائیں' },
  rideDone: { en: 'Ride finished', ur: 'رائیڈ مکمل ہو گئی' },
  rideDoneBody: { en: 'This ride is done. You can take the next delivery from Dashboard.', ur: 'یہ رائیڈ مکمل ہو گئی ہے۔ اگلی ڈیلیوری ڈیش بورڈ سے لے سکتے ہیں۔' },
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  deliverTo: { en: 'Deliver to', ur: 'ڈیلیور کریں' },
  customer: { en: 'Customer', ur: 'گاہک' },
  customerLocation: { en: 'Customer location', ur: 'گاہک کی لوکیشن' },
  callCustomer: { en: 'Call customer', ur: 'گاہک کو کال کریں' },
  chatCustomer: { en: 'Chat with customer', ur: 'گاہک سے بات کریں' },
  openMaps: { en: 'Open in Maps', ur: 'میپ میں کھولیں' },
  liveSharing: { en: 'Sharing live location', ur: 'لائیو لوکیشن شیئر ہو رہی ہے' },
  liveStarting: { en: 'Starting live location…', ur: 'لائیو لوکیشن شروع ہو رہی ہے…' },
  liveUnavailable: { en: 'Live location unavailable', ur: 'لائیو لوکیشن دستیاب نہیں ہے' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  pickedUp: { en: 'Mark picked up', ur: 'پک اپ نشان زد کریں' },
  onTheWay: { en: 'On the way', ur: 'راستے میں ہوں' },
  delivered: { en: 'Mark delivered', ur: 'ڈیلیور نشان زد کریں' },
  deliveryCode: { en: 'Delivery code (4 digits)', ur: 'ڈیلیوری کوڈ (4 ہندسے)' },
  pickupCode: { en: 'Pickup code (4 digits)', ur: 'پک اپ کوڈ (4 ہندسے)' },
  pickupCodeHint: { en: 'Ask the manager at the shop for the 4-digit pickup code. Enter it to mark picked up.', ur: 'دکان پر مینیجر سے 4 ہندسوں کا پک اپ کوڈ پوچھیں۔ پک اپ نشان زد کرنے کے لیے درج کریں۔' },
  invalidPickupCode: { en: 'Enter the 4-digit pickup code from the manager.', ur: 'مینیجر کا 4 ہندسوں کا پک اپ کوڈ درج کریں۔' },
  deliveryCodeHint: { en: 'Ask the customer for the 4-digit delivery code shown in their app. Enter it to mark delivered.', ur: 'گاہک سے ان کی ایپ میں دکھایا گیا 4 ہندسوں کا ڈیلیوری کوڈ پوچھیں۔ ڈیلیور نشان زد کرنے کے لیے درج کریں۔' },
  confirmDelivered: { en: 'Confirm delivered', ur: 'ڈیلیور کی تصدیق کریں' },
  cancelRide: { en: 'Cancel ride', ur: 'رائیڈ منسوخ کریں' },
  cancelReason: { en: 'Why are you cancelling?', ur: 'آپ کیوں منسوخ کر رہے ہیں؟' },
  cancelConfirm: { en: 'Cancel this ride? Another rider will be able to take it.', ur: 'یہ رائیڈ منسوخ کریں؟ کوئی اور رائیڈر اسے لے سکے گا۔' },
  confirmCancel: { en: 'Confirm cancellation', ur: 'منسوخی کی تصدیق کریں' },
  reasonUnreachable: { en: 'Customer unreachable', ur: 'گاہک سے رابطہ نہیں ہو سکا' },
  reasonAddress: { en: 'Wrong address', ur: 'غلط پتہ' },
  reasonBike: { en: 'Bike problem', ur: 'بائیک کا مسئلہ' },
  reasonOther: { en: 'Other reason', ur: 'کوئی اور وجہ' },
  cash: { en: 'Collect cash on delivery', ur: 'کیش آن ڈیلیوری وصول کریں' },
  failedLoad: { en: 'The ride could not be loaded.', ur: 'رائیڈ لوڈ نہیں ہو سکی۔' },
  loadingRide: { en: 'Loading your current ride…', ur: 'آپ کی موجودہ رائیڈ لوڈ ہو رہی ہے…' },
  invalidCode: { en: 'Enter the 4-digit delivery code from the customer.', ur: 'گاہک کا 4 ہندسوں کا ڈیلیوری کوڈ درج کریں۔' },
  stepPlaced: { en: 'Order placed', ur: 'آرڈر دیا گیا' },
  stepAccepted: { en: 'Ride accepted', ur: 'رائیڈ قبول کر لی گئی' },
  stepPickedUp: { en: 'Order picked up', ur: 'آرڈر پک کر لیا گیا' },
  stepOnTheWay: { en: 'On the way', ur: 'راستے میں' },
  stepDelivered: { en: 'Order delivered', ur: 'آرڈر ڈیلیور کر دیا گیا' },
  rideCancelled: { en: 'Ride cancelled', ur: 'رائیڈ منسوخ کر دی گئی' },
  deliveryFee: { en: 'Delivery fee', ur: 'ڈیلیوری فیس' },
  distance: { en: 'Distance', ur: 'فاصلہ' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  shopToCustomer: { en: 'Shop to customer', ur: 'دکان سے گاہک تک' },
  youToShop: { en: 'You to shop', ur: 'آپ سے دکان تک' },
  youToCustomer: { en: 'You to customer', ur: 'آپ سے گاہک تک' },
  distancePending: { en: 'Distance will show when shop/customer location is available.', ur: 'دکان/گاہک کی لوکیشن ملنے پر فاصلہ نظر آئے گا۔' },
};

// Rule 1 (2026-12-09): the FULL workflow, placed first — a ride only
// exists because the order was placed. Cancelled is not a step in the
// flow; it renders as a journey-ended note under the timeline.
const FLOW: Array<'placed' | 'accepted' | 'picked_up' | 'on_the_way' | 'delivered'> = [
  'placed',
  'accepted',
  'picked_up',
  'on_the_way',
  'delivered',
];

const CANCEL_REASONS = [
  'reasonUnreachable',
  'reasonAddress',
  'reasonBike',
  'reasonOther',
] as const;

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderCurrentScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const params = useLocalSearchParams<{ rideId?: string }>();
  const rideId = Array.isArray(params.rideId) ? params.rideId[0] : params.rideId;
  const [ride, setRide] = useState<RiderRide | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveState, setLiveState] = useState<LiveLocationState>('idle');
  const [liveReason, setLiveReason] = useState<string | null>(null);
  const [lastSharedAt, setLastSharedAt] = useState<Date | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [code, setCode] = useState('');
  const [pickupCode, setPickupCode] = useState('');
  const [showPickupCode, setShowPickupCode] = useState(false);
  const [showCancel, setShowCancel] = useState(false);
  // Rider v2: own GPS fix (same fix POSTed for the customer) for the map.
  const [ownPos, setOwnPos] = useState<{ latitude: number; longitude: number } | null>(null);
  const [cancelReason, setCancelReason] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Request timeout')), 30000));
    try {
      if (!silent) setError(null);
      // Active ride first: it is one row. The old order fetched the
      // full enriched ride history first whenever a rideId was passed,
      // which timed out into "The ride could not be loaded." even
      // though the ride was simply the current one.
      const active = await Promise.race([getActiveRide(), timeout]);
      if (!rideId || active?.id === rideId) {
        setRide(active);
      } else {
        const rides = await Promise.race([listRides(), timeout]);
        setRide(rides.find((r) => r.id === rideId) ?? active);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      // Silent (poll) failures must not pop an error over the live screen.
      if (!silent) setError(t(STR.failedLoad));
    }
  }, [rideId, t]);

  useEffect(() => {
    void load().finally(() => setLoading(false));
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
      onLocation: (latitude, longitude) => setOwnPos({ latitude, longitude }),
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
      if (!rideIdForLive || !['accepted', 'picked_up', 'on_the_way'].includes(rideStatusForLive ?? '')) {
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

  const advance = useCallback(async (status: 'picked_up' | 'on_the_way' | 'delivered', deliveryCode?: string, pickupCodeArg?: string) => {
    if (!ride || busy) return;
    setBusy(true);
    try {
      const next = await updateRideStatus(ride.id, status, { ...(deliveryCode ? { delivery_code: deliveryCode } : {}), ...(pickupCodeArg ? { pickup_code: pickupCodeArg } : {}) });
      if (status === 'picked_up') { setShowPickupCode(false); setPickupCode(''); }
      setRide(next);
      if (status === 'delivered') {
        stopLiveLocation();
        setShowCode(false);
        setCode('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusy(false);
    }
  }, [ride, busy, t]);

  const confirmDelivered = useCallback(() => {
    const trimmed = code.trim();
    // Mandatory: delivery is confirmed only with the customer's
    // 4-digit delivery code (same rule as the pickup code).
    if (!/^\d{4}$/.test(trimmed)) {
      setError(t(STR.invalidCode));
      return;
    }
    void advance('delivered', trimmed);
  }, [code, advance, t]);

  const confirmPickedUp = useCallback(() => {
    const trimmed = pickupCode.trim();
    if (!/^\d{4}$/.test(trimmed)) { setError(t(STR.invalidPickupCode)); return; }
    void advance('picked_up', undefined, trimmed);
  }, [pickupCode, advance, t]);

  const cancel = useCallback(async () => {
    if (!ride || busy || !cancelReason) return;
    setBusy(true);
    try {
      await updateRideStatus(ride.id, 'cancelled', { cancel_reason: cancelReason });
      stopLiveLocation();
      setRide(null);
      setShowCancel(false);
      setCancelReason(null);
      router.replace('/(rider)/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusy(false);
    }
  }, [ride, busy, cancelReason, t]);

  const openMaps = useCallback(() => {
    if (!ride?.delivery_address) return;
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ride.delivery_address)}`);
  }, [ride]);

  const openCustomerMaps = useCallback(() => {
    if (ride?.customer_latitude == null || ride?.customer_longitude == null) return;
    Linking.openURL(`https://maps.google.com/?q=${ride.customer_latitude},${ride.customer_longitude}`);
  }, [ride]);

  if (loading) {
    // Header + label stay on screen while loading — never a blank page.
    return (
      <RiderScreen title={t(STR.title)}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <ActivityIndicator size="large" color={c.blueText} />
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text, textAlign: 'center' }}>
            {t(STR.loadingRide)}
          </Text>
        </View>
      </RiderScreen>
    );
  }

  if (!ride) {
    return (
      <RiderScreen title={t(STR.title)}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
      >
        <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} onRetry={() => { setError(null); setLoading(true); void load().finally(() => setLoading(false)); }} />
        <RiderHero heading={error ? t(STR.failedLoad) : t(STR.noRide)} sub={error ? t(STR.tryAgain) : t(STR.noRideBody)} height={170} />
        <View style={{ marginTop: 16 }}>
          <AppButton label={t(STR.goDashboard)} onPress={() => router.replace('/(rider)/home')} />
        </View>
      </ScrollView>
      </RiderScreen>
    );
  }

  // Cancelled ends the journey: no step is marked done, the note below
  // the timeline says so.
  const stepIndex = ride.status === 'cancelled' ? -1 : FLOW.indexOf(ride.status);
  const isActive = ['accepted', 'picked_up', 'on_the_way'].includes(ride.status);
  // Live distances from this phone's GPS (updates as the rider moves),
  // backend last-fix values as fallback. Straight-line km, real pins only.
  const myLat = ownPos?.latitude ?? ride.live_latitude ?? null;
  const myLng = ownPos?.longitude ?? ride.live_longitude ?? null;
  const toShopKm = liveDistanceKm(myLat, myLng, ride.pickup_latitude ?? ride.shop_latitude, ride.pickup_longitude ?? ride.shop_longitude)
    ?? ride.rider_to_shop_distance_km ?? null;
  const toCustomerKm = liveDistanceKm(myLat, myLng, ride.customer_latitude, ride.customer_longitude)
    ?? ride.rider_to_customer_distance_km ?? null;
  const isDone = ride.status === 'delivered' || ride.status === 'cancelled';

  return (
    <RiderScreen title={t(STR.title)}>
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingTop: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {notice ? (
        <View style={{ backgroundColor: c.yellowTint, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.yellowText }}>{notice}</Text>
        </View>
      ) : null}

      {ride.scheduled_label ? (
        <View style={{ backgroundColor: c.yellowTint, borderColor: c.gYellow, borderWidth: 1, borderRadius: 16, padding: 14, marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
            {t(STR.scheduled)}: {ride.scheduled_label}
          </Text>
        </View>
      ) : null}

      {/* Rider v2 live map: pickup + drop + own position, while active. */}
      {isActive ? (
        <View style={{ marginTop: 12 }}>
          <LiveMap
            shop={
              (ride.pickup_latitude ?? ride.shop_latitude) != null &&
              (ride.pickup_longitude ?? ride.shop_longitude) != null
                ? {
                    latitude: (ride.pickup_latitude ?? ride.shop_latitude) as number,
                    longitude: (ride.pickup_longitude ?? ride.shop_longitude) as number,
                  }
                : null
            }
            customer={
              ride.customer_latitude != null && ride.customer_longitude != null
                ? { latitude: ride.customer_latitude, longitude: ride.customer_longitude }
                : null
            }
            rider={
              ownPos ??
              (ride.live_latitude != null && ride.live_longitude != null
                ? { latitude: ride.live_latitude, longitude: ride.live_longitude }
                : null)
            }
          />
        </View>
      ) : null}

      {/* Foodpanda-style timeline: accepted -> picked up -> on the way -> delivered. */}
      <View testID="delivery-timeline" style={{ backgroundColor: c.blueTint, borderColor: c.gBlue, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden' }}>
        <Gloss />
        {FLOW.map((step, i) => {
          const done = i <= stepIndex && ride.status !== 'cancelled';
          const completed = (i < stepIndex || ride.status === 'delivered') && ride.status !== 'cancelled';
          const current = i === stepIndex && ride.status !== 'cancelled' && ride.status !== 'delivered';
          const label =
            step === 'placed' ? t(STR.stepPlaced)
            : step === 'accepted' ? t(STR.stepAccepted)
            : step === 'picked_up' ? t(STR.stepPickedUp)
            : step === 'on_the_way' ? t(STR.stepOnTheWay)
            : t(STR.stepDelivered);
          return (
            <View key={step} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
              <View
                style={{
                  width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: completed ? c.fillGreen : current ? c.yellowTint : c.surfaceAlt,
                  borderWidth: current ? 3 : 1,
                  borderColor: current ? c.gBlue : c.border,
                }}
              >
                <Ionicons name={completed ? 'checkmark' : current ? 'ellipse' : 'ellipse-outline'} size={16} color={completed ? c.white : current ? c.blueText : c.textMuted} />
              </View>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: current ? c.blueText : done ? c.text : c.textMuted, marginLeft: 12 }}>
                {label}
              </Text>
            </View>
          );
        })}
        {ride.status === 'cancelled' ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8 }}>
            {t(STR.rideCancelled)}
          </Text>
        ) : null}
      </View>

      {/* Live location status (automatic while the ride is active). */}
      {isActive ? (
        <View style={{ backgroundColor: c.greenTint, borderColor: c.gGreen, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View
              style={{
                width: 10, height: 10, borderRadius: 5, marginRight: 10,
                backgroundColor: liveState === 'sharing' ? c.fillGreen : liveState === 'unavailable' ? c.fillRed : c.textMuted,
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
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: c.fillYellow }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: ON_YELLOW }}>{t(STR.tryAgain)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {isActive ? (
        <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
          {ride.distance_km != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
              {t(STR.shopToCustomer)}: {Number(ride.distance_km).toFixed(1)} km · {t(STR.deliveryFee)} Rs {ride.ride_fare ?? ride.delivery_fee ?? Math.max(100, Math.round((100 + 10 * Number(ride.distance_km)) / 10) * 10)}
            </Text>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>{t(STR.distancePending)}</Text>
          )}
          {toShopKm != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text, marginTop: 6 }}>
              {t(STR.youToShop)}: {toShopKm.toFixed(1)} km
            </Text>
          ) : null}
          {toCustomerKm != null ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.text, marginTop: 4 }}>
              {t(STR.youToCustomer)}: {toCustomerKm.toFixed(1)} km
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Rule 2 (2026-12-09): rider info ends on completion. Once the
          ride is delivered/cancelled this whole card — customer name,
          phone, live location, call/chat — is hidden; only the timeline
          above and the finished state below remain. A delivered ride
          opened from Performance/history shows the same finished state. */}
      {isActive ? (
      <View style={{ backgroundColor: c.yellowTint, borderColor: c.gYellow, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 64, height: 64, borderRadius: 14, overflow: 'hidden' }}>
            <PictureImage uri={pickPhoto(ride.item_image_url, (ride as any).image_url)} kind="milk" seed={(ride as any).id ?? (ride as any).order_id ?? ride.items_summary} label={ride.items_summary ?? 'Order product'} style={{ width: 64, height: 64 }} />
          </View>
          <Text numberOfLines={2} style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>
            {ride.items_summary ?? `Rs ${ride.total_amount}`}
          </Text>
        </View>
        <CodBreakdown item={ride} />
        {ride.pickup_address ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 }}>
            <Ionicons name="storefront" size={22} color={c.blueText} />
            <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>
              {t(STR.pickup)}{ride.shop_name ? ` · ${ride.shop_name}` : ''}: {ride.pickup_address}
            </Text>
          </View>
        ) : null}
        {ride.delivery_address ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
            <Ionicons name="home" size={22} color={c.greenText} />
            <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text }}>
              {t(STR.deliverTo)}: {ride.delivery_address}
            </Text>
          </View>
        ) : null}
        {ride.customer_name ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 8 }}>
            {t(STR.customer)}: {ride.customer_name}
            {ride.customer_phone ? ` · ${ride.customer_phone}` : ''}
          </Text>
        ) : null}
        {/* Customer location: live coordinates when the backend returns
            them, otherwise the delivery address (never invented). */}
        <View testID="customer-location" style={{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
            {t(STR.customerLocation)}
          </Text>
          {ride.customer_latitude != null && ride.customer_longitude != null ? (
            <TouchableOpacity onPress={openCustomerMaps} style={{ marginTop: 6, minHeight: 44, justifyContent: 'center' }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.blueText }}>
                {ride.customer_latitude.toFixed(5)}, {ride.customer_longitude.toFixed(5)} · {t(STR.openMaps)} →
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 6 }}>
              {ride.delivery_address ?? ''}
            </Text>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
          {ride.customer_phone ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(`tel:${ride.customer_phone}`)}
              style={{ flex: 1, height: 48, borderRadius: 14, backgroundColor: c.fillGreen, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.white }}>{t(STR.callCustomer)}</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => router.push({ pathname: '/(rider)/chat', params: { rideId: ride.id } })}
            style={{ flex: 1, height: 48, borderRadius: 14, backgroundColor: c.fillBlue, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.white }}>{t(STR.chatCustomer)}</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={openMaps} style={{ marginTop: 12, alignItems: 'center', paddingVertical: 6 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.blueText }}>{t(STR.openMaps)} →</Text>
        </TouchableOpacity>
      </View>
      ) : null}

      {isActive ? (
        <View style={{ gap: 12, marginTop: 16 }}>
          {ride.status === 'accepted' ? (
            showPickupCode ? (
              <>
                <Text style={{ alignSelf: 'flex-start', backgroundColor: c.blueTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.blueText }}>
                  {t(STR.pickupCode)}
                </Text>
                <TextInput
                  value={pickupCode}
                  onChangeText={(v) => setPickupCode(v.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  placeholderTextColor={c.textMuted}
                  keyboardType="number-pad"
                  maxLength={4}
                  testID="pickup-code-input"
                  style={{ backgroundColor: c.blueTint, borderColor: c.gBlue, borderWidth: 2, borderRadius: 20, paddingHorizontal: 16, height: 56, fontSize: 20, color: c.blueText, letterSpacing: 8, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' }}
                />
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: 'center' }}>{t(STR.pickupCodeHint)}</Text>
                <AppButton label={t(STR.pickedUp)} variant="info" onPress={confirmPickedUp} loading={busy} />
              </>
            ) : (
              <AppButton label={t(STR.pickedUp)} variant="info" onPress={() => setShowPickupCode(true)} loading={busy} />
            )
          ) : ride.status === 'picked_up' ? (
            <AppButton label={t(STR.onTheWay)} variant="order" onPress={() => void advance('on_the_way')} loading={busy} />
          ) : showCode ? (
            <>
              <Text style={{ alignSelf: 'flex-start', backgroundColor: c.yellowTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: 'hidden', fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.yellowText }}>
                {t(STR.deliveryCode)}
              </Text>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                placeholderTextColor={c.textMuted}
                keyboardType="number-pad"
                maxLength={4}
                testID="delivery-code-input"
                style={{
                  backgroundColor: c.yellowTint, borderColor: c.gYellow, borderWidth: 2,
                  borderRadius: 20, paddingHorizontal: 16, height: 56,
                  fontSize: 20, color: c.yellowText, letterSpacing: 8,
                  fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center',
                }}
              />
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: 'center' }}>
                {t(STR.deliveryCodeHint)}
              </Text>
              <AppButton label={t(STR.confirmDelivered)} variant="success" onPress={confirmDelivered} loading={busy} />
            </>
          ) : (
            <AppButton label={t(STR.delivered)} variant="success" onPress={() => setShowCode(true)} loading={busy} />
          )}
          {ride.status === 'accepted' ? (
            showCancel ? (
              <View style={{ backgroundColor: c.redTint, borderColor: c.gRed, borderWidth: 1, borderRadius: 20, padding: 16 }}>
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }}>
                  {t(STR.cancelReason)}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                  {CANCEL_REASONS.map((key) => {
                    const selected = cancelReason === t(STR[key]);
                    return (
                      <TouchableOpacity
                        key={key}
                        onPress={() => setCancelReason(t(STR[key]))}
                        style={{
                          borderRadius: 8, paddingHorizontal: 14, paddingVertical: 10,
                          borderWidth: 1, borderColor: selected ? c.fillRed : c.border,
                          backgroundColor: selected ? c.redTint : 'transparent',
                        }}
                      >
                        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: selected ? c.redText : c.text }}>
                          {t(STR[key])}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={{ marginTop: 14 }}>
                  <AppButton label={t(STR.confirmCancel)} variant="danger" onPress={() => void cancel()} loading={busy} disabled={!cancelReason} />
                </View>
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: 'center', marginTop: 10 }}>
                  {t(STR.cancelConfirm)}
                </Text>
              </View>
            ) : (
              <AppButton label={t(STR.cancelRide)} variant="danger" onPress={() => setShowCancel(true)} loading={busy} />
            )
          ) : null}
        </View>
      ) : null}

      {isDone ? (
        <View style={{ marginTop: 16 }}>
          <EmptyState title={t(STR.rideDone)} message={t(STR.rideDoneBody)} />
          <AppButton label={t(STR.goDashboard)} onPress={() => router.replace('/(rider)/home')} />
        </View>
      ) : null}
    </ScrollView>
    </RiderScreen>
  );
}
