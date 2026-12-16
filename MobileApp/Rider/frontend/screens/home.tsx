// Rider Dashboard (Home tab) — online/offline availability + incoming
// delivery requests, inDrive-style: the rider sees unassigned deliveries
// and accepts one. ONE active ride at a time is enforced server-side
// (accept returns 409 while another ride is active / taken); the screen
// never invents rides — empty states until the backend returns real rows.
//
// Dispatch contract (Part B, 2026-12-09 — parallel backend worker):
//   POST /api/v1/rider/availability {online}
//   GET  /api/v1/rider/incoming
//   POST /api/v1/rider/incoming/{order_id}/accept   (409 = already taken)
//   POST /api/v1/rider/incoming/{order_id}/decline
// Availability has no GET in the contract, so the toggle starts OFF on
// each open unless an active ride exists (an active ride implies online).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import { AppButton } from '@shared/components/common/AppButton';
import { RideCard } from '@rider/components/RideCard';
import {
  acceptIncomingRequest,
  declineIncomingRequest,
  getActiveRide,
  getRiderMe,
  listIncomingRequests,
  setRiderAvailability,
  type IncomingRequest,
  type RiderRide,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';
import { LiveMap } from '@shared/components/LiveMap';
import { RiderScreen, RiderHero, SectionTitle, Gloss } from '@rider/components/RiderChrome';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { Ionicons } from '@expo/vector-icons';
import { CodBreakdown } from '@rider/components/CodBreakdown';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Rider Dashboard', ur: 'رائیڈر ڈیش بورڈ' },
  online: { en: 'Online', ur: 'آن لائن' },
  offline: { en: 'Offline', ur: 'آف لائن' },
  onlineHint: { en: 'You can receive new delivery requests.', ur: 'آپ نئی ڈیلیوری کی درخواستیں حاصل کر سکتے ہیں۔' },
  offlineHint: { en: 'You will not receive new delivery requests.', ur: 'آپ کو نئی ڈیلیوری کی درخواستیں نہیں ملیں گی۔' },
  currentRide: { en: 'Current ride', ur: 'موجودہ رائیڈ' },
  incoming: { en: 'Incoming delivery requests', ur: 'آنے والی ڈیلیوری کی درخواستیں' },
  noRequests: { en: 'No requests right now', ur: 'ابھی کوئی درخواست نہیں ہے' },
  noRequestsBody: { en: 'New delivery requests will appear here when managers dispatch orders.', ur: 'مینجرز کے آرڈر بھیجنے پر نئی ڈیلیوری کی درخواستیں یہاں نظر آئیں گی۔' },
  notVerified: { en: 'Verification pending', ur: 'تصدیق زیر التوا ہے' },
  notVerifiedBody: { en: 'Your documents are under review. You can go online after approval.', ur: 'آپ کے دستاویزات کا جائزہ لیا جا رہا ہے۔ منظوری کے بعد آپ آن لائن جا سکیں گے۔' },
  completeOnboarding: { en: 'Complete onboarding', ur: 'آن بورڈنگ مکمل کریں' },
  failedLoad: { en: 'Requests could not be loaded.', ur: 'درخواستیں لوڈ نہیں ہو سکیں۔' },
  alreadyTaken: { en: 'Already taken — another rider accepted this delivery.', ur: 'پہلے ہی لی جا چکی ہے — کسی اور رائیڈر نے یہ ڈیلیوری قبول کر لی ہے۔' },
  failedAvailability: { en: 'Could not change availability. Please try again.', ur: 'دستیابی تبدیل نہیں ہو سکی۔ دوبارہ کوشش کریں۔' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  pickup: { en: 'Pickup', ur: 'پک اپ' },
  drop: { en: 'Drop', ur: 'ڈراپ' },
  distance: { en: 'Distance', ur: 'فاصلہ' },
  deliveryFee: { en: 'Delivery fee', ur: 'ڈیلیوری فیس' },
  accept: { en: 'Accept', ur: 'قبول کریں' },
  decline: { en: 'Decline', ur: 'مسترد کریں' },
  order: { en: 'Order', ur: 'آرڈر' },
  feePending: { en: 'Delivery price not set yet', ur: 'ڈیلیوری کی قیمت ابھی طے نہیں ہوئی' },
  distancePending: { en: 'Distance not available yet', ur: 'فاصلہ ابھی دستیاب نہیں ہے' },
  scheduled: { en: 'Scheduled delivery', ur: 'طے شدہ ڈیلیوری' },
  shopToCustomer: { en: 'Shop to customer', ur: 'دکان سے گاہک تک' },
  greeting: { en: 'Assalam-o-Alaikum, Rider', ur: 'السلام علیکم، رائیڈر' },
  greetingSub: { en: 'Fresh milk, delivered by you today', ur: 'تازہ دودھ، آج آپ کے ذریعے پہنچایا جائے گا' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function isConflict(e: unknown): boolean {
  return e instanceof Error && /failed: 409\b/.test(e.message);
}

function IncomingCard({
  item,
  index,
  busy,
  onAccept,
  onDecline,
}: {
  item: IncomingRequest;
  index: number;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  // Google-theme tint rotation across incoming request cards.
  const cardTint = [c.blueTint, c.greenTint, c.yellowTint, c.redTint][index % 4];
  const cardHue = [c.gBlue, c.gGreen, c.gYellow, c.gRed][index % 4];
  return (
    <View
      testID={`incoming-request-${item.order_id}`}
      style={{
        backgroundColor: cardTint, borderColor: cardHue, borderWidth: 1,
        borderRadius: 20, padding: 16, marginBottom: 12, overflow: 'hidden',
      }}
    >
      <Gloss />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 16, overflow: 'hidden' }}>
          <PictureImage uri={pickPhoto(item.item_image_url, (item as any).image_url)} kind="milk" seed={(item as any).id ?? (item as any).order_id ?? item.items_summary} index={index} label={item.items_summary ?? 'Order product'} style={{ width: 72, height: 72 }} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.text }}>
            {t(STR.order)}{item.order_number != null ? ` #${item.order_number}` : ''}
          </Text>
          {item.items_summary ? (
            <Text numberOfLines={2} style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 2 }}>
              {item.items_summary}
            </Text>
          ) : null}
        </View>
        {(item.ride_fare ?? item.delivery_fee) != null ? (
          <View style={{ backgroundColor: c.fillYellow, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 13, color: ON_YELLOW }}>
              Rs {item.ride_fare ?? item.delivery_fee}
            </Text>
          </View>
        ) : null}
      </View>
      {item.customer_name ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, marginTop: 8 }}>
          {item.customer_name}
        </Text>
      ) : null}
      {item.pickup_address ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 }}>
          <Ionicons name="storefront" size={22} color={c.blueText} />
          <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>
            {t(STR.pickup)}: {item.pickup_address}
          </Text>
        </View>
      ) : null}
      {item.drop_address ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 8 }}>
          <Ionicons name="home" size={22} color={c.greenText} />
          <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text }}>
            {t(STR.drop)}: {item.drop_address}
          </Text>
        </View>
      ) : null}
      {item.scheduled_label ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 8 }}>
          {t(STR.scheduled)}: {item.scheduled_label}
        </Text>
      ) : null}
      {item.distance_km != null ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.text, marginTop: 8 }}>
          {t(STR.shopToCustomer)}: {Number(item.distance_km).toFixed(1)} km · Fare Rs {item.ride_fare ?? item.delivery_fee ?? Math.max(100, Math.round((100 + 10 * Number(item.distance_km)) / 10) * 10)}
        </Text>
      ) : (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 8 }}>
          {t(STR.distancePending)}
        </Text>
      )}
      <CodBreakdown item={item} />
      {/* Rider v2: pickup -> drop map when the backend sends coordinates. */}
      {((item.pickup_latitude ?? item.shop_latitude) != null &&
        (item.pickup_longitude ?? item.shop_longitude) != null) ||
      ((item.drop_latitude ?? item.customer_latitude) != null &&
        (item.drop_longitude ?? item.customer_longitude) != null) ? (
        <View style={{ marginTop: 12 }}>
          <LiveMap
            height={180}
            shop={
              (item.pickup_latitude ?? item.shop_latitude) != null &&
              (item.pickup_longitude ?? item.shop_longitude) != null
                ? {
                    latitude: (item.pickup_latitude ?? item.shop_latitude) as number,
                    longitude: (item.pickup_longitude ?? item.shop_longitude) as number,
                  }
                : null
            }
            customer={
              (item.drop_latitude ?? item.customer_latitude) != null &&
              (item.drop_longitude ?? item.customer_longitude) != null
                ? {
                    latitude: (item.drop_latitude ?? item.customer_latitude) as number,
                    longitude: (item.drop_longitude ?? item.customer_longitude) as number,
                  }
                : null
            }
          />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
        <TouchableOpacity
          onPress={onAccept}
          disabled={busy}
          accessibilityRole="button"
          style={{ flex: 1, height: 52, borderRadius: 12, backgroundColor: c.fillGreen, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}
        >
          {busy ? (
            <ActivityIndicator size="small" color={c.white} />
          ) : (
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.white }}>{t(STR.accept)}</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onDecline}
          disabled={busy}
          accessibilityRole="button"
          style={{ flex: 1, height: 52, borderRadius: 12, borderWidth: 2, borderColor: c.fillRed, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}
        >
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.redText }}>{t(STR.decline)}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function RiderHomeScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [online, setOnline] = useState(false);
  const [verified, setVerified] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [active, setActive] = useState<RiderRide | null>(null);
  const [incoming, setIncoming] = useState<IncomingRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    try {
      if (!silent) setError(null);
      const me = await getRiderMe();
      setOnboarded(me.rider_profile !== null);
      setVerified(me.verification_status === 'approved');
      if (me.rider_profile && me.verification_status === 'approved') {
        const act = await getActiveRide();
        setActive(act);
        // Restore the backend online flag: riders set online in the DB
        // must see live orders on open, not a forced-offline toggle.
        setOnline(act ? true : me.rider_profile.is_online === true);
        setIncoming(act ? [] : await listIncomingRequests());
      } else {
        setActive(null);
        setIncoming([]);
      }
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      if (!silent) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  // While online with no active ride, refresh the incoming list every
  // 10s so a dispatched request appears without a manual pull.
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const activeRef = useRef(active);
  activeRef.current = active;
  const verifiedRef = useRef(verified);
  verifiedRef.current = verified;
  useFocusEffect(
    useCallback(() => {
      const tick = () => {
        if (!verifiedRef.current || activeRef.current) return;
        void load(true);
      };
      const id = setInterval(tick, 10_000);
      return () => clearInterval(id);
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const onToggleOnline = useCallback(async (v: boolean) => {
    if (toggling || !verified) return;
    const prev = online;
    setOnline(v);
    setToggling(true);
    try {
      await setRiderAvailability(v);
      setNotice(null);
      if (v) await load(true);
      else setIncoming([]);
    } catch (e) {
      setOnline(prev);
      setError(e instanceof Error ? e.message : t(STR.failedAvailability));
    } finally {
      setToggling(false);
    }
  }, [toggling, verified, online, load, t]);

  const onAccept = useCallback(async (orderId: string) => {
    if (busyId) return;
    setBusyId(orderId);
    try {
      const ride = await acceptIncomingRequest(orderId);
      setActive(ride);
      setIncoming([]);
      router.push({ pathname: '/(rider)/current', params: { rideId: ride.id } });
    } catch (e) {
      if (isConflict(e)) {
        setNotice(t(STR.alreadyTaken));
        await load(true);
      } else {
        setError(e instanceof Error ? e.message : t(STR.failedLoad));
      }
    } finally {
      setBusyId(null);
    }
  }, [busyId, load, t]);

  const onDecline = useCallback(async (orderId: string) => {
    if (busyId) return;
    setBusyId(orderId);
    try {
      await declineIncomingRequest(orderId);
      setIncoming((prev) => prev.filter((r) => r.order_id !== orderId));
    } catch (e) {
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setBusyId(null);
    }
  }, [busyId, t]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  return (
    <RiderScreen title={t(STR.title)} onBell={() => router.push('/(rider)/notifications')} bellLabel={t(STR.notifications)}>
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {notice ? (
        <View style={{ backgroundColor: c.yellowTint, borderRadius: 12, padding: 12, marginBottom: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.yellowText }}>{notice}</Text>
        </View>
      ) : null}
      <RiderHero heading={t(STR.greeting)} sub={t(STR.greetingSub)} height={140} />

      {!onboarded ? (
        <View style={{ backgroundColor: c.yellowTint, borderColor: c.gYellow, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.yellowText }}>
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
            testID="availability-toggle"
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              backgroundColor: online ? c.greenTint : c.yellowTint,
              borderColor: online ? c.gGreen : c.gYellow, borderWidth: 1,
              borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden',
            }}
          >
            <Gloss />
            <View>
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: online ? c.greenText : c.yellowText }}>
                {online ? t(STR.online) : t(STR.offline)}
              </Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                {online ? t(STR.onlineHint) : t(STR.offlineHint)}
              </Text>
            </View>
            <Switch
              value={online}
              onValueChange={(v) => void onToggleOnline(v)}
              disabled={!verified || toggling}
              trackColor={{ false: c.border, true: c.fillGreen }}
              thumbColor={c.white}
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
        <View>
          <SectionTitle>{t(STR.currentRide)}</SectionTitle>
          <RideCard
            item={active}
            actionLabel="open"
            onAction={() => router.push({ pathname: '/(rider)/current', params: { rideId: active.id } })}
          />
        </View>
      ) : null}

      {verified && (online || incoming.length > 0) && !active ? (
        <View>
          <SectionTitle>{t(STR.incoming)}</SectionTitle>
          {incoming.length === 0 ? (
            <EmptyState title={t(STR.noRequests)} message={t(STR.noRequestsBody)} />
          ) : (
            incoming.map((req, i) => (
              <IncomingCard
                key={req.order_id}
                item={req}
                index={i}
                busy={busyId === req.order_id}
                onAccept={() => void onAccept(req.order_id)}
                onDecline={() => void onDecline(req.order_id)}
              />
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
    </RiderScreen>
  );
}
