// Rider notifications — ride-event feed (assigned / picked up / delivered /
// cancelled), derived from the rider's real rides. No unread badge in v1:
// read-tracking needs a notifications-table column that does not exist yet.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { RiderScreen, Gloss } from '@rider/components/RiderChrome';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import {
  listRiderNotifications,
  type RiderNotificationItem,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';

const STR = {
  title: { en: 'Notifications', ur: 'اطلاعات' },
  empty: { en: 'No notifications yet', ur: 'ابھی کوئی اطلاع نہیں ہے' },
  emptyBody: { en: 'New rides and delivery updates will appear here.', ur: 'نئی رائیڈز اور ڈیلیوری کی اپڈیٹس یہاں نظر آئیں گی۔' },
  failedLoad: { en: 'Notifications could not be loaded.', ur: 'اطلاعات لوڈ نہیں ہو سکیں۔' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderNotificationsScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [items, setItems] = useState<RiderNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setItems(await listRiderNotifications());
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.failedLoad));
    }
  }, [t]);

  useEffect(() => {
    load().finally(() => setLoading(false));
    const id = setInterval(() => { void load(); }, 10_000);
    return () => clearInterval(id);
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
    <RiderScreen title={t(STR.title)} backFallback="/(rider)/home">
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
    >
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {items.length === 0 ? (
        <EmptyState title={t(STR.empty)} message={t(STR.emptyBody)} />
      ) : (
        items.map((n, i) => (
          <View
            key={n.id}
            style={{
              backgroundColor: [c.blueTint, c.greenTint, c.yellowTint, c.redTint][i % 4], borderColor: c.sectionBorder, borderWidth: 1,
              borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden',
              flexDirection: 'row', gap: 12,
            }}
          >
            <Gloss />
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: [c.fillBlue, c.fillGreen, c.fillYellow, c.fillRed][i % 4], alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="notifications" size={22} color={i % 4 === 2 ? c.primaryDeep : c.white} />
            </View>
            <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text }}>
              {n.title}
            </Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, marginTop: 4 }}>
              {n.message}
            </Text>
            </View>
          </View>
        ))
      )}
    </ScrollView>
    </RiderScreen>
  );
}
