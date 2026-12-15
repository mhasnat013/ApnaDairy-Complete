// Customer notifications: list, mark read, unread count.
import { showPopup } from '@shared/components/common/Popup';
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { EmptyState } from '@shared/components/common/EmptyState';
import { Card } from '@shared/components/common/Card';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage, type LangEntry } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { friendlyErrorMessage } from '@shared/components/common/ErrorPopup';
import {
  listNotifications, markNotificationRead, markAllNotificationsRead,
  type AppNotification,
} from '@customer/services/accountService';
import { clearSession } from '@shared/api/client';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


const STR: Record<string, LangEntry> = {
  title: { en: 'Notifications', ur: 'اطلاعات' },
  unread: { en: 'unread', ur: 'ناخواندہ' },
  allCaughtUp: { en: 'All caught up', ur: 'سب دیکھ لیا گیا' },
  markAllRead: { en: 'Mark all read', ur: 'سب کو پڑھا ہوا نشان زد کریں' },
  empty: { en: 'No notifications yet.', ur: 'ابھی کوئی اطلاع نہیں ہے۔' },
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
// Kind chip label + where a tap lands (order/ride/delivered → orders,
// fresh-milk promo → home). Unknown kinds just mark read.
const KIND_LABEL: Record<string, LangEntry> = {
  order: { en: 'Order', ur: 'آرڈر' },
  ride: { en: 'Rider', ur: 'رائیڈر' },
  delivery: { en: 'Delivered', ur: 'ڈیلیور ہو گیا' },
  promo: { en: 'Fresh milk', ur: 'تازہ دودھ' },
  payment: { en: 'Payment', ur: 'ادائیگی' },
  complaint: { en: 'Complaint', ur: 'شکایت' },
  verification: { en: 'Verification', ur: 'تصدیق' },
};

function routeForKind(kind: string): string | null {
  if (kind === 'order' || kind === 'ride' || kind === 'delivery') return '/(customer)/orders';
  if (kind === 'promo') return '/(customer)/home';
  return null;
}

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function NotificationsScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    try {
      const res = await listNotifications();
      setItems(res.items ?? []);
      setUnread(res.unread_count ?? 0);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const markRead = async (n: AppNotification) => {
    const route = routeForKind(n.kind);
    if (route) router.push(route as never);
    if (n.is_read) return;
    try {
      await markNotificationRead(n.id);
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnread((u) => Math.max(0, u - 1));
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    }
  };

  const markAll = async () => {
    try {
      await markAllNotificationsRead();
      setItems((list) => list.map((x) => ({ ...x, is_read: true })));
      setUnread(0);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { showPopup(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    }
  };

  return (
    <Screen
      title={t(STR.title)}
      subtitle={unread > 0 ? `${unread} ${t(STR.unread)}` : t(STR.allCaughtUp)}
      backgroundColor={c.background}
    >
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.greenText} /></View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {unread > 0 && (
            <Pressable style={styles.markAll} onPress={markAll}>
              <Text style={styles.markAllText}>{t(STR.markAllRead)}</Text>
            </Pressable>
          )}
          {items.map((n) => (
            <Pressable key={n.id} onPress={() => markRead(n)}>
              <Card style={[styles.card, { backgroundColor: n.is_read ? c.card : c.accentTint }, !n.is_read && styles.unreadCard]}>
                <View style={styles.row}>
                  {!n.is_read && <View style={styles.dot} />}
                  <View style={styles.info}>
                    {KIND_LABEL[n.kind] ? (
                      <Text style={styles.kindChip}>{t(KIND_LABEL[n.kind])}</Text>
                    ) : null}
                    <Text style={[styles.titleText, !n.is_read && styles.titleUnread]}>{n.title}</Text>
                    {n.body ? <Text style={styles.body}>{n.body}</Text> : null}
                    <Text style={styles.time}>
                      {n.created_at ? new Date(n.created_at).toLocaleString('en-PK') : ''}
                    </Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
          {items.length === 0 && (
            <EmptyState title={t(STR.empty)} />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 32 },
    // Mark-all-read: rectangular yellow button, ink label (
    // both modes) — a real coloured button, not a bare text link.
    markAll: { alignSelf: 'flex-end', marginBottom: 16, backgroundColor: c.fillYellow, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
    markAllText: { fontSize: 14, fontWeight: '700', color: INK },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    unreadCard: { borderWidth: 1.5, borderColor: c.secondary },
    row: { flexDirection: 'row', alignItems: 'flex-start' },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.danger, marginTop: 6, marginRight: 10 },
    info: { flex: 1 },
    kindChip: { alignSelf: 'flex-start', fontSize: 11, fontWeight: '700', color: INK, backgroundColor: c.fillYellow, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginBottom: 6, overflow: 'hidden' },
    titleText: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
    titleUnread: { fontWeight: '700' },
    body: { fontSize: 14, color: c.textMuted, marginTop: 4, lineHeight: 20 },
    time: { fontSize: 12, color: c.textMuted, marginTop: 6 },
    empty: { textAlign: 'center', color: c.textMuted, marginVertical: 24, fontSize: 15 },
  });
}
