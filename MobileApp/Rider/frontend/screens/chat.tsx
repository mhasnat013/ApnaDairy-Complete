// Rider chat with the customer for one ride.
// Follows app/(customer)/orders/[id]/chat.tsx exactly: poll every 10s
// (Phase 1, no realtime), own bubbles forest, customer bubbles surface.
// Thread lives on the delivery row (same messages array the customer reads).
// Rule 3 (2026-12-09): a completed order's chat is closed — no saved
// messages are shown, no input; see closeChat below.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import {
  getRideMessages,
  sendRideMessage,
  type RiderMessage,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';

// Ink label on fillYellow fills (theme contract; no ink token exists).
const ON_YELLOW = '#14231a';

const STR = {
  title: { en: 'Customer chat', ur: 'گاہک سے بات چیت' },
  empty: { en: 'No messages yet. Say hello to your customer.', ur: 'ابھی کوئی پیغام نہیں ہے۔ اپنے گاہک کو سلام کہیں۔' },
  placeholder: { en: 'Type a message…', ur: 'پیغام لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  noRide: { en: 'No ride was selected. Please open a ride from Current.', ur: 'کوئی رائیڈ منتخب نہیں ہوئی۔ براہ کرم موجودہ سے رائیڈ کھولیں۔' },
  failedLoad: { en: 'Failed to load chat.', ur: 'چیٹ لوڈ نہیں ہو سکی۔' },
  notSent: { en: 'Message not sent. Try again.', ur: 'پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔' },
  chatClosed: { en: 'This chat is closed', ur: 'یہ چیٹ بند ہو گئی ہے' },
  chatClosedBody: { en: 'The order is complete. Messages are not saved after delivery.', ur: 'آرڈر مکمل ہو گیا ہے۔ ڈیلیوری کے بعد پیغامات محفوظ نہیں کیے جاتے۔' },
  you: { en: 'You', ur: 'آپ' },
  customer: { en: 'Customer', ur: 'گاہک' },
  manager: { en: 'Area manager', ur: 'ایریا مینیجر' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function RiderChatScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { rideId } = useLocalSearchParams<{ rideId?: string }>();
  const id = Array.isArray(rideId) ? rideId[0] : rideId;
  const router = useRouter();

  const [messages, setMessages] = useState<RiderMessage[]>([]);
  const [party, setParty] = useState<{ customer?: string | null; shop?: string | null; items?: string | null; total?: number | null }>({});
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Rule 3 (2026-12-09): a completed order's chat is CLOSED — no saved
  // messages, no input. closedRef mirrors the state for the poll timer.
  const [chatClosed, setChatClosed] = useState(false);
  const closedRef = useRef(false);
  const listRef = useRef<FlatList>(null);

  const closeChat = useCallback(() => {
    // Clear any cached thread content for this order: nothing is kept
    // once the order completes.
    closedRef.current = true;
    setChatClosed(true);
    setMessages([]);
    setDraft('');
  }, []);

  // First-load + in-flight guards live in refs: depending on the
  // `loading` state recreated refresh (and the poll interval) on every
  // flip, and unguarded 3s polls stacked up behind a slow request —
  // the chat sat on the spinner. One request at a time, spinner off
  // in finally, simple popup only (never a raw server message).
  const firstLoadRef = useRef(true);
  const inFlightRef = useRef(false);
  const refresh = useCallback(async () => {
    if (!id) {
      setLoading(false);
      setError(t(STR.noRide));
      return;
    }
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const thread = await getRideMessages(id);
      if (thread.closed) {
        closeChat();
      } else {
        setMessages(thread.messages);
        setParty({ customer: thread.customer_name, shop: thread.shop_name, items: thread.items_summary, total: thread.order_total });
      }
      setError(null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      if (firstLoadRef.current) setError(t(STR.failedLoad));
    } finally {
      inFlightRef.current = false;
      firstLoadRef.current = false;
      setLoading(false);
    }
  }, [id, router, t, closeChat]);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (!closedRef.current) refresh();
    }, 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  // Closed state comes from the messages endpoint itself (closed /
  // chat_closed). The old fallback also fetched the full ride history
  // (listRides) on every chat open — heavy enough to stall this screen.

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending || !id || closedRef.current) return;
    setSending(true);
    try {
      const updated = await sendRideMessage(id, text);
      setMessages(updated);
      setDraft('');
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(t(STR.notSent));
    } finally {
      setSending(false);
    }
  }, [id, draft, sending, router]);

  const renderItem = ({ item }: { item: RiderMessage }) => {
    // Rider v2: manager messages appear here too — label by role.
    const role = item.sender_role || item.from;
    const mine = role === 'rider';
    const roleLabel = mine ? t(STR.you) : role === 'manager' ? t(STR.manager) : t(STR.customer);
    return (
      <View style={[styles.bubbleRow, mine ? styles.mineRow : styles.theirsRow]}>
        <View
          style={[
            styles.bubble,
            {
              backgroundColor: mine ? c.fillBlue : c.surfaceAlt,
              borderColor: c.border,
            },
          ]}
        >
          <Text style={{ fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 2, color: mine ? c.white : c.blueText }}>
            {roleLabel}
          </Text>
          <Text style={[styles.bubbleText, { color: mine ? c.white : c.text }]}>{item.text}</Text>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  return (
    <Screen title={party.customer?.trim() ? party.customer : t(STR.title)} backFallback="/(rider)/chats">
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      {(party.shop || party.items || party.total != null) && !chatClosed ? (
        <Text style={{ fontSize: 13, fontFamily: 'BricolageGrotesque_400Regular', color: c.textMuted, paddingHorizontal: 16, paddingVertical: 8 }}>
          {[party.shop, party.items, party.total != null ? `Rs ${party.total}` : null].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {chatClosed ? (
          <View testID="chat-closed" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, textAlign: 'center' }}>
              {t(STR.chatClosed)}
            </Text>
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
              {t(STR.chatClosedBody)}
            </Text>
          </View>
        ) : (
          <>
            {messages.length === 0 ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.textMuted, textAlign: 'center' }}>
                  {t(STR.empty)}
                </Text>
              </View>
            ) : (
              <FlatList
                ref={listRef}
                data={messages}
                keyExtractor={(_, i) => String(i)}
                renderItem={renderItem}
                contentContainerStyle={{ paddingVertical: 12 }}
                onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
              />
            )}
            <View style={[styles.inputRow, { borderTopColor: c.border }]}>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t(STR.placeholder)}
                placeholderTextColor={c.textMuted}
                style={[styles.input, { backgroundColor: c.input, color: c.text, borderColor: c.border }]}
                multiline
              />
              <Pressable
                onPress={() => void send()}
                disabled={sending || !draft.trim()}
                accessibilityRole="button"
                style={[styles.sendButton, { backgroundColor: c.fillYellow, opacity: sending || !draft.trim() ? 0.5 : 1 }]}
              >
                {/* Google theme: send fill is fillYellow — ink label. */}
                <Text style={[styles.sendText, { color: ON_YELLOW }]}>{t(STR.send)}</Text>
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row', marginVertical: 4, paddingHorizontal: 4 },
  mineRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleText: { fontSize: 15, fontFamily: 'BricolageGrotesque_400Regular' },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderTopWidth: 1, paddingTop: 10, paddingBottom: 8,
  },
  input: {
    flex: 1, borderRadius: 24, borderWidth: 1,
    paddingHorizontal: 16, paddingVertical: 10, fontSize: 15,
    fontFamily: 'BricolageGrotesque_400Regular', maxHeight: 110,
  },
  sendButton: { height: 48, borderRadius: 14, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
});
