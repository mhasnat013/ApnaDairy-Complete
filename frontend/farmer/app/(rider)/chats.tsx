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
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import { EmptyState } from '../../src/components/common/EmptyState';
import {
  getActiveRide,
  listRides,
  type RiderRide,
} from '../../src/services/riderService';
import { clearSession } from '../../src/api/client';
import { Logo } from '../../src/components/common/Logo';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#202124';

const STR = {
  title: { en: 'Chats', ur: 'چیٹس' },
  subtitle: { en: 'Your chats with customers and the area manager', ur: 'گاہکوں اور ایریا مینیجر کے ساتھ آپ کی چیٹس' },
  noChats: { en: 'No chats yet', ur: 'ابھی کوئی چیٹ نہیں ہے' },
  noChatsBody: { en: 'Accept a ride and your chat with the customer will appear here.', ur: 'رائیڈ قبول کریں اور گاہک کے ساتھ آپ کی چیٹ یہاں نظر آئے گی۔' },
  activeRide: { en: 'Active ride', ur: 'جاری رائیڈ' },
  chatClosed: { en: 'Chat closed', ur: 'چیٹ بند ہے' },
  failedLoad: { en: 'Chats could not be loaded.', ur: 'چیٹس لوڈ نہیں ہو سکیں۔' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function ChatRow({ ride, active, index }: { ride: RiderRide; active: boolean; index: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const when = ride.created_at ? new Date(ride.created_at) : null;
  // Rule 3 (2026-12-09): a completed ride's chat is closed — the row
  // says so; opening it shows the closed state, no saved messages.
  const closed = ride.status === 'delivered' || ride.status === 'cancelled';
  const cardTint = [c.blueTint, c.greenTint, c.yellowTint, c.redTint][index % 4];
  const avatarFill = [c.fillBlue, c.fillGreen, c.fillYellow, c.fillRed][index % 4];
  return (
    <TouchableOpacity
      testID={`chat-thread-${ride.id}`}
      onPress={() => router.push({ pathname: '/(rider)/chat', params: { rideId: ride.id } })}
      style={{
        backgroundColor: cardTint, borderColor: c.border, borderWidth: 1,
        borderRadius: 20, padding: 16, marginBottom: 12,
        flexDirection: 'row', alignItems: 'center',
      }}
    >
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
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>
          {ride.customer_name ?? 'Customer'}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
          {active ? t(STR.activeRide) : closed ? t(STR.chatClosed) : ride.status.replace('_', ' ')}
          {when && !Number.isNaN(when.getTime()) ? ` · ${when.toLocaleDateString()}` : ''}
        </Text>
        {ride.delivery_address ? (
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }} numberOfLines={1}>
            {ride.delivery_address}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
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
    try {
      setError(null);
      const [active, history] = await Promise.all([
        getActiveRide().catch(() => null),
        listRides(),
      ]);
      setActiveId(active?.id ?? null);
      // Active ride first, then history newest-first (backend order).
      const all = active && !history.some((r) => r.id === active.id)
        ? [active, ...history]
        : history;
      setRides(all);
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

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo size={40} />
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.text }}>
          {t(STR.title)}
        </Text>
      </View>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 2 }}>
        {t(STR.subtitle)}
      </Text>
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
  );
}
