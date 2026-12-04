// Rider chat with the customer for one ride.
// Follows app/(customer)/orders/[id]/chat.tsx exactly: poll every 10s
// (Phase 1, no realtime), own bubbles forest, customer bubbles surface.
// Thread lives on the delivery row (same messages array the customer reads).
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
import { Screen } from '../../src/components/common/Screen';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import {
  getRideMessages,
  sendRideMessage,
  type RiderMessage,
} from '../../src/services/riderService';
import { clearSession } from '../../src/api/client';

const STR = {
  title: { en: 'Customer chat', ur: 'گاہک سے بات چیت' },
  empty: { en: 'No messages yet. Say hello to your customer.', ur: 'ابھی کوئی پیغام نہیں ہے۔ اپنے گاہک کو سلام کہیں۔' },
  placeholder: { en: 'Type a message…', ur: 'پیغام لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  noRide: { en: 'No ride was selected. Please open a ride from Navigation.', ur: 'کوئی رائیڈ منتخب نہیں ہوئی۔ براہ کرم نیویگیشن سے رائیڈ کھولیں۔' },
  failedLoad: { en: 'Failed to load chat.', ur: 'چیٹ لوڈ نہیں ہو سکی۔' },
  notSent: { en: 'Message not sent. Try again.', ur: 'پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔' },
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
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);

  const refresh = useCallback(async () => {
    if (!id) {
      setLoading(false);
      setError(t(STR.noRide));
      return;
    }
    try {
      setMessages(await getRideMessages(id));
      setError(null);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      if (loading) setError(e instanceof Error ? e.message : t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [id, loading, router, t]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, [refresh]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending || !id) return;
    setSending(true);
    try {
      const updated = await sendRideMessage(id, text);
      setMessages(updated);
      setDraft('');
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : t(STR.notSent));
    } finally {
      setSending(false);
    }
  }, [id, draft, sending, router]);

  const renderItem = ({ item }: { item: RiderMessage }) => {
    const mine = item.from === 'rider';
    return (
      <View style={[styles.bubbleRow, mine ? styles.mineRow : styles.theirsRow]}>
        <View
          style={[
            styles.bubble,
            {
              backgroundColor: mine ? c.primary : c.surface,
              borderColor: c.border,
            },
          ]}
        >
          <Text style={[styles.bubbleText, { color: mine ? c.surface : c.text }]}>{item.text}</Text>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <Screen title={t(STR.title)}>
      <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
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
            style={[styles.input, { backgroundColor: c.surface, color: c.text, borderColor: c.border }]}
            multiline
          />
          <Pressable
            onPress={() => void send()}
            disabled={sending || !draft.trim()}
            accessibilityRole="button"
            style={[styles.sendButton, { backgroundColor: c.crimson, opacity: sending || !draft.trim() ? 0.5 : 1 }]}
          >
            {/* THEME 2026-12-04: send fill is the crimson token, now amber — dark label. */}
            <Text style={[styles.sendText, { color: c.primaryDeep }]}>{t(STR.send)}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row', marginVertical: 4, paddingHorizontal: 4 },
  mineRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10 },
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
  sendButton: { height: 48, borderRadius: 24, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 15, fontFamily: 'BricolageGrotesque_700Bold' },
});
