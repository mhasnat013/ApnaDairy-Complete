// Two-way chat with the assigned rider for a delivery.
// Phase 1 = polling every 10s for new messages (no realtime yet).
// Rule 3 (2026-12-09): when the order completes the chat closes and no
// chat is saved — closed state, no history, no input.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import {
  sendRiderMessage,
  type RiderMessage,
} from '@customer/services/riderService';
import { clearSession } from '@shared/api/client';
import { trackOrder } from '@customer/services/orderService';



const STR = {
  title: { en: 'Rider chat', ur: 'رائیڈر سے بات چیت' },
  yourRider: { en: 'Your rider', ur: 'آپ کا رائیڈر' },
  empty: { en: 'No messages yet. Say hello to your rider.', ur: 'ابھی کوئی پیغام نہیں ہے۔ اپنے رائیڈر کو سلام کہیں۔' },
  placeholder: { en: 'Type a message…', ur: 'پیغام لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  noOrder: { en: 'No order was selected. Please open an order from My Orders.', ur: 'کوئی آرڈر منتخب نہیں ہوا۔ براہ کرم میرے آرڈرز سے آرڈر کھولیں۔' },
  failedLoad: { en: 'Failed to load chat.', ur: 'چیٹ لوڈ نہیں ہو سکی۔' },
  notSent: { en: 'Message not sent. Try again.', ur: 'پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔' },
  noDelivery: { en: 'No delivery assigned yet. Please try again once a rider is assigned.', ur: 'ابھی ڈیلیوری مقرر نہیں ہوئی۔ رائیڈر مقرر ہونے کے بعد دوبارہ کوشش کریں۔' },
  chatClosed: { en: 'This chat is closed', ur: 'یہ چیٹ بند ہو گئی ہے' },
  chatClosedBody: { en: 'The order is delivered. Messages are not saved.', ur: 'آرڈر ڈیلیور ہو گیا ہے۔ پیغامات محفوظ نہیں کیے جاتے۔' },
  chatClosedCancelled: { en: 'This order was cancelled, so the chat is closed. Messages are not saved.', ur: 'یہ آرڈر منسوخ ہو گیا تھا، اس لیے چیٹ بند ہے۔ پیغامات محفوظ نہیں کیے جاتے۔' },
  you: { en: 'You', ur: 'آپ' },
  manager: { en: 'Area manager', ur: 'ایریا مینیجر' },
  riderRole: { en: 'Rider', ur: 'رائیڈر' },
};


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderChatScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { id, deliveryId, riderName } = useLocalSearchParams<{
    id: string;
    deliveryId: string;
    riderName?: string;
  }>();
  const orderId = Array.isArray(id) ? id[0] : id;
  const did = Array.isArray(deliveryId) ? deliveryId[0] : deliveryId;
  const router = useRouter();
  const rider = Array.isArray(riderName) ? riderName[0] : riderName;

  const [messages, setMessages] = useState<RiderMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Rule 3 (2026-12-09): a completed order's chat is CLOSED — no saved
  // messages, no input. closedRef mirrors the state for the poll timer.
  const [chatClosed, setChatClosed] = useState(false);
  const [closedCancelled, setClosedCancelled] = useState(false);
  const closedRef = useRef(false);
  const listRef = useRef<FlatList>(null);

  const refresh = useCallback(async () => {
    // Missing orderId used to return before setLoading(false), leaving the
    // spinner on screen forever.
    if (!orderId) {
      setLoading(false);
      setError(t(STR.noOrder));
      return;
    }
    try {
      const delivery = await trackOrder(orderId);
      // The backend returns chat_closed (or an empty thread) for a
      // completed order; a delivered/cancelled delivery status closes
      // the chat too. Either way: clear any cached thread content —
      // nothing is saved once the order completes.
      // Every terminal status closes the chat — completed/cancelled/
      // rejected orders are never shown as an open thread. Normalized
      // so case/spelling variants from any payload still close it.
      const ds = (delivery.status ?? '').trim().toLowerCase();
      const closed =
        delivery.chat_closed === true ||
        ['delivered', 'completed', 'cancelled', 'canceled', 'rejected', 'failed'].includes(ds);
      if (closed) {
        closedRef.current = true;
        setChatClosed(true);
        setClosedCancelled(['cancelled', 'canceled', 'rejected', 'failed'].includes(ds));
        setMessages([]);
        setDraft('');
      } else {
        setMessages(delivery.messages ?? []);
      }
      setError(null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      if (loading) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [orderId, loading, router, t]);

  // Initial load + poll every 10s (Phase 1: no realtime). Polling stops
  // once the chat closes — completion is terminal.
  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (!closedRef.current) refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending || closedRef.current) return;
    // No delivery yet: previously a silent no-op. Say so instead of
    // leaving the user wondering why nothing was sent.
    if (!did) {
      setError(t(STR.noDelivery));
      return;
    }
    setSending(true);
    try {
      const updated = await sendRiderMessage(did, text);
      setMessages(updated);
      setDraft('');
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.notSent));
    } finally {
      setSending(false);
    }
  }, [did, draft, sending, router, t]);

  const renderItem = ({ item }: { item: RiderMessage }) => {
    // Rider v2: the order thread includes manager messages — label
    // every sender by role (customer / rider / area manager).
    const role = item.sender_role || item.from;
    const mine = role === 'customer';
    const roleLabel = mine ? t(STR.you) : role === 'manager' ? t(STR.manager) : t(STR.riderRole);
    return (
      <View style={[styles.bubbleRow, mine ? styles.mineRow : styles.theirsRow]}>
        {!mine ? (
          <View style={[styles.avatar, { backgroundColor: role === 'manager' ? c.fillYellow : c.primary }]}>
            <Text style={[styles.avatarText, { color: role === 'manager' ? c.onSecondary : c.white }]}>
              {role === 'manager' ? 'M' : (rider ?? 'R').charAt(0).toUpperCase()}
            </Text>
          </View>
        ) : null}
        <View style={[styles.bubble, mine ? { backgroundColor: c.primary, borderBottomRightRadius: 4 } : { backgroundColor: c.card, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: c.border }]}>
          <Text style={[styles.roleText, { color: mine ? c.white : c.yellowText }]}>{roleLabel}</Text>
          <Text style={[styles.msgText, { color: mine ? c.white : c.text }]}>
            {item.text}
          </Text>
          {item.created_at ? (
            <Text style={[styles.time, { color: mine ? c.white : c.textMuted }]}>
              {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          ) : null}
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <Screen title={t(STR.title)} backgroundColor={c.background}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={c.greenText} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      title={rider && !chatClosed ? rider : t(STR.title)}
      subtitle={
        // Rule 2/3: a closed chat names no rider.
        chatClosed
          ? orderId
            ? `Order #${orderId.slice(0, 8)}`
            : undefined
          : rider
            ? `with ${rider}${orderId ? ` · Order #${orderId.slice(0, 8)}` : ''}`
            : orderId
              ? `Order #${orderId.slice(0, 8)}`
              : undefined
      }
      backgroundColor={c.background}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <ErrorPopup
          visible={!!error}
          message={error}
          onClose={() => setError(null)}
          onRetry={() => { setError(null); refresh(); }}
        />

        {rider && !chatClosed ? (
          <View style={[styles.headerCard, { backgroundColor: c.card, borderColor: c.border }]}>
            <View style={[styles.headerAvatar, { backgroundColor: c.primary }]}>
              <Text style={[styles.headerAvatarText, { color: c.white }]}>{rider.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerName, { color: c.text }]}>{rider}</Text>
              <Text style={[styles.headerSub, { color: c.textMuted }]}>
                {orderId ? `Order #${orderId.slice(0, 8)}` : t(STR.yourRider)}
              </Text>
            </View>
            <View style={[styles.liveDot, { backgroundColor: c.fillGreen }]} />
          </View>
        ) : null}

        {chatClosed ? (
          <View testID="chat-closed" style={[styles.center, { backgroundColor: c.accentTint, borderWidth: 1, borderColor: c.border, borderRadius: 20, margin: 16 }]}>
            <Text style={[styles.emptyText, { color: c.text, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16 }]}>
              {t(STR.chatClosed)}
            </Text>
            <Text style={[styles.emptyText, { color: c.textMuted, marginTop: 8 }]}>
              {t(closedCancelled ? STR.chatClosedCancelled : STR.chatClosedBody)}
            </Text>
          </View>
        ) : (
          <>
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(_, i) => `msg-${i}`}
              renderItem={renderItem}
              contentContainerStyle={styles.list}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
              ListEmptyComponent={
                <View style={[styles.center, { backgroundColor: c.accentTint, borderWidth: 1, borderColor: c.border, borderRadius: 20, margin: 16 }]}>
                  <Text style={[styles.emptyText, { color: c.textMuted }]}>
                    {t(STR.empty)}
                  </Text>
                </View>
              }
            />

            <View style={[styles.composer, { borderTopColor: c.line, backgroundColor: c.background }]}>
              <TextInput
                style={[styles.input, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
                value={draft}
                onChangeText={setDraft}
                placeholder={t(STR.placeholder)}
                placeholderTextColor={c.textMuted}
                multiline
                maxLength={1000}
                editable={!sending}
              />
              <Pressable
                onPress={send}
                disabled={sending || !draft.trim()}
                // v3: Send is the primary action — red CTA (theme's red token).
                style={[styles.sendBtn, { backgroundColor: c.fillYellow }, (!draft.trim() || sending) && styles.sendBtnDim]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={c.onSecondary} />
                ) : (
                  <Text style={[styles.sendText, { color: c.onSecondary }]}>{t(STR.send)}</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

/* Messages are fetched via trackOrder(orderId) from orderService. */

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 12,
  },
  headerAvatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center', marginRight: 12,
  },
  headerAvatarText: { fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16 },
  headerName: { fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16 },
  headerSub: { fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, marginTop: 2 },
  liveDot: { width: 10, height: 10, borderRadius: 5 },
  list: { paddingVertical: 12, paddingHorizontal: 4, flexGrow: 1 },
  bubbleRow: { marginBottom: 10, flexDirection: 'row', alignItems: 'flex-end' },
  mineRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  avatar: {
    width: 28, height: 28, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', marginRight: 8,
  },
  avatarText: { fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12 },
  bubble: { maxWidth: '78%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  roleText: { fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 2 },
  msgText: { fontSize: 15, lineHeight: 21 },
  time: { fontSize: 11, marginTop: 4 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 100,
  },
  sendBtn: {
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginLeft: 8,
    justifyContent: 'center',
    minHeight: 44,
  },
  sendBtnDim: { opacity: 0.5 },
  sendText: { fontFamily: 'BricolageGrotesque_700Bold' },
});
