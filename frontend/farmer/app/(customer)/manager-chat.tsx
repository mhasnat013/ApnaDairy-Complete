// Customer <-> area-manager chat for one shop (rider v2).
// Entry: shop page + order detail ("Chat with manager").
// Contract: GET/POST /api/v1/chat/manager/{manager_id} via chatService.
// Polls every 10s like the order chat. If the endpoint 404s/503s
// (backend not deployed yet) the screen shows an honest unavailable
// state with retry — it never crashes and never fakes a thread.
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
import { AppButton } from '../../src/components/common/AppButton';
import { useTheme } from '../../src/theme/ThemeContext';
import { useLanguage } from '../../src/i18n/LanguageContext';
import { ErrorPopup } from '../../src/components/common/ErrorPopup';
import {
  getManagerMessages,
  sendManagerMessage,
  type ManagerMessage,
} from '../../src/services/customer/chatService';
import { clearSession } from '../../src/api/client';

// Ink label on yellow fills (Google yellow #FBBC04) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#202124';


const STR = {
  title: { en: 'Chat with manager', ur: 'مینجر سے بات چیت' },
  manager: { en: 'Area manager', ur: 'ایریا مینیجر' },
  you: { en: 'You', ur: 'آپ' },
  rider: { en: 'Rider', ur: 'رائیڈر' },
  empty: {
    en: 'No messages yet. Ask the manager about your order or the shop.',
    ur: 'ابھی کوئی پیغام نہیں ہے۔ مینیجر سے اپنے آرڈر یا دکان کے بارے میں پوچھیں۔',
  },
  placeholder: { en: 'Type a message…', ur: 'پیغام لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  unavailable: { en: 'Manager chat is not available yet', ur: 'مینجر چیٹ ابھی دستیاب نہیں ہے' },
  unavailableBody: {
    en: 'This chat will work once the shop enables it. Please try again later.',
    ur: 'دکان کے فعال کرتے ہی یہ چیٹ کام کرے گی۔ براہ کرم بعد میں دوبارہ کوشش کریں۔',
  },
  retry: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  noManager: { en: 'No shop was selected. Please open a shop first.', ur: 'کوئی دکان منتخب نہیں ہوئی۔ پہلے دکان کھولیں۔' },
  notSent: { en: 'Message not sent. Try again.', ur: 'پیغام نہیں بھیجا جا سکا۔ دوبارہ کوشش کریں۔' },
};

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

function isUnavailable(e: unknown): boolean {
  return e instanceof Error && /failed: (404|503)\b/.test(e.message);
}

export default function ManagerChatScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  const params = useLocalSearchParams<{ managerId?: string; managerName?: string }>();
  const managerId = Array.isArray(params.managerId) ? params.managerId[0] : params.managerId;
  const managerName = Array.isArray(params.managerName) ? params.managerName[0] : params.managerName;

  const [messages, setMessages] = useState<ManagerMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList>(null);
  const loadedRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!managerId) {
      setLoading(false);
      setError(t(STR.noManager));
      return;
    }
    try {
      const thread = await getManagerMessages(managerId);
      setMessages(thread);
      setUnavailable(false);
      loadedRef.current = true;
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      // Backend not deployed yet (404/503): honest unavailable state.
      // A later poll failure after a successful load keeps the thread.
      if (isUnavailable(e) && !loadedRef.current) setUnavailable(true);
      else if (!loadedRef.current) setUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, [managerId, router, t]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 10_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending || !managerId) return;
    setSending(true);
    try {
      const updated = await sendManagerMessage(managerId, text);
      // Some backends return only the new message; if the reply is
      // shorter than the thread we already show, refetch instead of
      // dropping history.
      if (updated.length >= messages.length) setMessages(updated);
      else await refresh();
      setDraft('');
      setUnavailable(false);
      loadedRef.current = true;
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      if (isUnavailable(e)) setUnavailable(true);
      else setError(e instanceof Error ? e.message : t(STR.notSent));
    } finally {
      setSending(false);
    }
  }, [draft, sending, managerId, messages.length, refresh, router, t]);

  const roleLabel = (role: string): string =>
    role === 'customer' ? t(STR.you) : role === 'rider' ? t(STR.rider) : t(STR.manager);

  const renderItem = ({ item }: { item: ManagerMessage }) => {
    const role = item.sender_role || item.from;
    const mine = role === 'customer';
    return (
      <View style={[styles.bubbleRow, mine ? styles.mineRow : styles.theirsRow]}>
        <View
          style={[
            styles.bubble,
            mine
              ? { backgroundColor: c.fillBlue, borderBottomRightRadius: 4 }
              : { backgroundColor: c.greenTint, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: c.border },
          ]}
        >
          <Text style={[styles.role, { color: mine ? c.white : c.yellowText }]}>
            {roleLabel(role)}
          </Text>
          <Text style={[styles.msgText, { color: mine ? c.white : c.text }]}>{item.text}</Text>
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
      title={t(STR.title)}
      subtitle={managerName || t(STR.manager)}
      backgroundColor={c.background}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <ErrorPopup visible={!!error} message={error} onClose={() => setError(null)} />
        {unavailable && messages.length === 0 ? (
          <View testID="manager-chat-unavailable" style={[styles.center, { backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.border, borderRadius: 20, margin: 16 }]}>
            <Text style={[styles.emptyTitle, { color: c.text }]}>{t(STR.unavailable)}</Text>
            <Text style={[styles.emptyText, { color: c.textMuted, marginTop: 8 }]}>
              {t(STR.unavailableBody)}
            </Text>
            <View style={{ marginTop: 16, alignSelf: 'stretch' }}>
              <AppButton label={t(STR.retry)} onPress={() => { setLoading(true); void refresh(); }} />
            </View>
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
                <View style={[styles.center, { backgroundColor: c.yellowTint, borderWidth: 1, borderColor: c.border, borderRadius: 20, margin: 16 }]}>
                  <Text style={[styles.emptyText, { color: c.textMuted }]}>{t(STR.empty)}</Text>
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
                onPress={() => void send()}
                disabled={sending || !draft.trim()}
                accessibilityRole="button"
                style={[styles.sendBtn, { backgroundColor: c.fillYellow }, (!draft.trim() || sending) && styles.sendBtnDim]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color={INK} />
                ) : (
                  <Text style={[styles.sendText, { color: INK }]}>{t(STR.send)}</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  emptyTitle: { fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  list: { paddingVertical: 12, paddingHorizontal: 4, flexGrow: 1 },
  bubbleRow: { marginBottom: 10, flexDirection: 'row', alignItems: 'flex-end' },
  mineRow: { justifyContent: 'flex-end' },
  theirsRow: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  role: { fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 2 },
  msgText: { fontSize: 15, lineHeight: 21 },
  time: { fontSize: 11, marginTop: 4 },
  composer: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingVertical: 10, paddingHorizontal: 4, borderTopWidth: 1,
  },
  input: {
    flex: 1, borderWidth: 1, borderRadius: 24,
    paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, maxHeight: 100,
  },
  // Rectangular yellow send button (radius 8), ink label.
  sendBtn: {
    borderRadius: 8, paddingHorizontal: 18, paddingVertical: 10,
    marginLeft: 8, justifyContent: 'center', minHeight: 44,
  },
  sendBtnDim: { opacity: 0.5 },
  sendText: { fontFamily: 'BricolageGrotesque_700Bold' },
});
