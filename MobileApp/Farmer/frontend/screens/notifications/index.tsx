// REDESIGN v4 (2026-12-04): contrast rebuild — unread rows on amber,
// bordered rows, tinted "Mark all" pill, designed empty-state panel.
// Logic, routes, service calls unchanged.
// Notifications tab — offers, payments, and verification updates.
// Tapping a notification marks it read and opens the matching screen.
// Real data via engagementService (GET /api/v1/farmer/notifications/).

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { shouldRefetch } from '@shared/utils/focusCache';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner, FarmerIconDisc } from '@farmer/components/FarmerBits';
import { Card } from '@shared/components/common/Card';
import { ErrorRetry } from '@shared/components/common/ErrorRetry';
import { EmptyState } from '@shared/components/common/EmptyState';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import type { AppNotification } from '@farmer/types/farmerModels';
import {
  getNotifications,
  markRead,
  markAllRead,
} from '@farmer/services/engagementService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  markAll: { en: 'Mark all as read', ur: 'سب کو پڑھا ہوا نشان زد کریں' },
  noNotifications: { en: 'No notifications', ur: 'کوئی اطلاع نہیں' },
  caughtUp: { en: 'You are all caught up.', ur: 'آپ مکمل اپ ڈیٹ ہیں۔' },
  offer: { en: 'Offer', ur: 'آفر' },
  payment: { en: 'Payment', ur: 'ادائیگی' },
  verification: { en: 'Verification', ur: 'تصدیق' },
  manager: { en: 'Manager', ur: 'مینجر' },
  complaint: { en: 'Complaint', ur: 'شکایت' },
  notice: { en: 'Notice', ur: 'اطلاع' },
};

// Type label shown under each notification title (STR keys).
const TYPE_LABEL_KEY: Record<string, 'offer' | 'payment' | 'verification' | 'manager' | 'complaint' | 'notice'> = {
  offer_received: 'offer',
  payment_received: 'payment',
  verification: 'verification',
  manager_assigned: 'manager',
  complaint_reply: 'complaint',
  info: 'notice',
};

// Deep-link route per notification type; undefined means tap does nothing.
function routeFor(n: AppNotification): '/sales' | '/payments' | '/complaints' | undefined {
  if (n.type === 'offer_received') return '/sales';
  if (n.type === 'payment_received') return '/payments';
  if (n.type === 'complaint_reply') return '/complaints';
  return undefined;
}

// Single notification row: unread gets an amber dot + bold title.
function NotificationRow({ item, onPress }: { item: AppNotification; onPress: () => void }) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  return (
    <Pressable onPress={onPress} style={S.rowPress}>
      {/* Unread rows sit on amber so new items jump out; read rows stay surface. */}
      <Card style={[S.rowCard, !item.read && S.rowCardUnread]}>
        <View style={S.row}>
          <FarmerIconDisc name="notifications-outline" size={44} />
          {!item.read && <View style={S.dot} />}
          <View style={S.rowText}>
            <Text style={[S.title, !item.read && S.titleUnread]}>{item.title}</Text>
            <Text style={S.type}>{t(STR[TYPE_LABEL_KEY[item.type] ?? 'notice'])}</Text>
            <Text style={S.message} numberOfLines={2}>
              {item.message}
            </Text>
            <Text style={S.date}>{item.date}</Text>
          </View>
        </View>
      </Card>
    </Pressable>
  );
}

// Notifications tab screen.
export default function NotificationsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reloads notifications from the service.
  const load = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      setItems(await getNotifications());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Notifications could not be loaded. Please try again.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Refresh when the screen gains focus (skipped if fetched <30s ago).
  useFocusEffect(useCallback(() => {
    if (shouldRefetch('notifications')) load();
    else setLoading(false);
  }, [load]));

  // Tap: mark read (best-effort), then follow the type's deep link.
  // A failed read-mark must never swallow the tap.
  async function handlePress(item: AppNotification) {
    if (!item.read) {
      try {
        await markRead(item.id);
      } catch {
        // Read-mark failed; navigation still proceeds below.
      }
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    }
    const route = routeFor(item);
    if (route) router.push(route);
  }

  // Marks everything read. On failure the read states stay as-is, so the
  // badges keep showing the true server state.
  async function handleMarkAll() {
    try {
      await markAllRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Leave states unchanged; the next load shows the true state.
    }
  }

  const unreadCount = items.filter((n) => !n.read).length;

  if (loading) {
    return (
      <Screen title={t(STR.notifications)}>
        <View style={S.center}>
          <ActivityIndicator size="large" color={c.success} />
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen title={t(STR.notifications)}>
        <ErrorRetry message={error} onRetry={load} />
      </Screen>
    );
  }

  return (
    <Screen title={t(STR.notifications)}>
      {unreadCount > 0 && (
        <Pressable onPress={handleMarkAll} style={S.markAll}>
          <Text style={S.markAllText}>{t(STR.markAll)}</Text>
        </Pressable>
      )}
      <FlatList
        ListHeaderComponent={<FarmerBanner kind="shop" title={t(STR.notifications)} height={110} />}
        data={items}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NotificationRow item={item} onPress={() => handlePress(item)} />}
        ListEmptyComponent={
          <View style={S.emptyPanel}>
            <EmptyState title={t(STR.noNotifications)} message={t(STR.caughtUp)} />
          </View>
        }
        contentContainerStyle={items.length === 0 ? S.emptyWrap : S.list}
      />
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48 },
  markAll: {
    alignSelf: 'flex-end',
    marginBottom: 12,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: c.amberTint,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 999,
  },
  markAllText: { color: c.accentText, fontSize: 14, fontFamily: 'BricolageGrotesque_700Bold' },
  list: { paddingBottom: 24 },
  emptyWrap: { flexGrow: 1, justifyContent: 'center' },
  emptyPanel: {
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 8,
  },
  rowPress: { marginBottom: 12 },
  rowCard: { padding: 16, borderWidth: 1, borderColor: c.border },
  rowCardUnread: { backgroundColor: c.amberTint, borderColor: c.accent },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: c.crimson,
    marginTop: 7,
    marginRight: 12,
  },
  rowText: { flex: 1 },
  title: {
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
  },
  titleUnread: { fontFamily: 'BricolageGrotesque_700Bold' },
  type: {
    fontSize: 12,
    color: c.textMuted,
    marginTop: 4,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  message: { fontSize: 14, color: c.text, marginTop: 4, fontFamily: 'BricolageGrotesque_400Regular', lineHeight: 20 },
  date: { fontSize: 12, color: c.textMuted, marginTop: 8, fontFamily: 'BricolageGrotesque_400Regular' },
});
