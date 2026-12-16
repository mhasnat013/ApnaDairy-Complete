// Rider Chats (Chat tab) — the rider's chat threads with customers, one
// per ride. Threads live on the delivery row (the same messages array
// the customer reads); tapping a row opens the per-ride thread at
// /(rider)/chat?rideId=… which sends/receives through the existing
// rider-portal messages service (10s polling, no placeholders).
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import {
  getActiveRide,
  type RiderRide,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';
import { RiderScreen, Gloss } from '@rider/components/RiderChrome';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Chats', ur: 'چیٹس' },
  subtitle: { en: 'Your chats with customers and the area manager', ur: 'گاہکوں اور ایریا مینیجر کے ساتھ آپ کی چیٹس' },
  noChats: { en: 'No chats yet', ur: 'ابھی کوئی چیٹ نہیں ہے' },
  noChatsBody: { en: 'Accept a ride and your chat with the customer will appear here.', ur: 'رائیڈ قبول کریں اور گاہک کے ساتھ آپ کی چیٹ یہاں نظر آئے گی۔' },
  activeRide: { en: 'Active ride', ur: 'جاری رائیڈ' },
  customerRole: { en: 'Customer', ur: 'گاہک' },
  failedLoad: { en: 'Chats could not be loaded.', ur: 'چیٹس لوڈ نہیں ہو سکیں۔' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function ChatRow({ ride, active, index }: { ride: RiderRide; active: boolean; index: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const when = ride.created_at ? new Date(ride.created_at) : null;
  const cardTint = [c.blueTint, c.greenTint, c.yellowTint, c.redTint][index % 4];
  const avatarFill = [c.fillBlue, c.fillGreen, c.fillYellow, c.fillRed][index % 4];
  return (
    <TouchableOpacity
      testID={`chat-thread-${ride.id}`}
      onPress={() => router.push({ pathname: '/(rider)/chat', params: { rideId: ride.id } })}
      style={{
        backgroundColor: cardTint, borderColor: c.border, borderWidth: 1,
        borderRadius: 20, padding: 16, marginBottom: 12, overflow: 'hidden',
        flexDirection: 'row', alignItems: 'center',
      }}
    >
      <Gloss />
      <View
        style={{
          width: 48, height: 48, borderRadius: 24, backgroundColor: avatarFill,
          alignItems: 'center', justifyContent: 'center', marginRight: 12,
        }}
      >
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: index % 4 === 2 ? ON_YELLOW : c.white }}>
          {(ride.customer_name ?? 'C').trim().charAt(0).toUpperCase() || 'C'}
        </Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text, flexShrink: 1 }} numberOfLines={1}>
            {ride.customer_name ?? 'Customer'}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted }}>
            {(() => { const at = (ride as any).last_message_at ?? ride.created_at; const d = at ? new Date(at) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''; })()}
          </Text>
        </View>
        <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 12, color: c.textMuted, marginTop: 1 }}>
          {t(STR.customerRole)}{active ? ` · ${t(STR.activeRide)}` : ''}
        </Text>
        {(ride as any).last_message ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }} numberOfLines={1}>
            {(ride as any).last_message_from === 'rider' ? ((ride as any).last_message_read ? '✓✓ ' : '✓ ') : ''}{(ride as any).last_message}
          </Text>
        ) : ride.delivery_address ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }} numberOfLines={1}>
            {ride.delivery_address}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function RiderChatsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [rides, setRides] = useState<RiderRide[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // One active ride at a time, so there is exactly one live chat.
    // The old load also fetched the full ride history (listRides —
    // every past ride enriched server-side) just to filter it back
    // down to active rows; that is what left this tab loading.
    try {
      setError(null);
      const active = await Promise.race([getActiveRide(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);
      setActiveId(active?.id ?? null);
      setRides(active ? [active].sort((a: any, b: any) => String(b.last_message_at ?? b.created_at ?? '').localeCompare(String(a.last_message_at ?? a.created_at ?? ''))) : []);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  return (
    <RiderScreen title={t(STR.title)} subtitle={t(STR.subtitle)}>
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ marginTop: 16 }}>
        {rides.length === 0 ? (
          <EmptyState title={t(STR.noChats)} message={t(STR.noChatsBody)} />
        ) : (
          rides.map((ride, i) => (
            <ChatRow key={ride.id} ride={ride} active={ride.id === activeId} index={i} />
          ))
        )}
      </View>
    </ScrollView>
    </RiderScreen>
  );
}
