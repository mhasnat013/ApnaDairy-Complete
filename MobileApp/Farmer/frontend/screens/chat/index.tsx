// AI chatbot — chat with the ApnaDairy dairy assistant.
// Route: /chat (top-level Stack route, NO tab bar — reachable from every
// role via the floating chat button; a farmer opening it must NOT see
// customer tabs, so it lives outside the (customer) Tabs group).
// Moved from app/(customer)/chat/index.tsx (Worker C) — same screen,
// same backend, only the route + relative imports changed.
// Backend: POST /api/v1/chat/ via chatService (unchanged).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { router } from 'expo-router';
import { askAssistant } from '@customer/services/chatService';
import { clearSession } from '@shared/api/client';


const STR = {
  title: { en: 'AI Assistant', ur: 'اے آئی اسسٹنٹ' },
  subtitle: { en: 'ApnaDairy', ur: 'اپنا ڈیری' },
  emptyTitle: { en: 'Ask the ApnaDairy assistant', ur: 'اپنا ڈیری اسسٹنٹ سے پوچھیں' },
  emptyBody: { en: 'Ask anything about milk, ghee, orders, or delivery.', ur: 'دودھ، گھی، آرڈرز یا ڈیلیوری کے بارے میں کچھ بھی پوچھیں۔' },
  suggestionFreshness: { en: 'How do I check the freshness of milk?', ur: 'دودھ کی تازگی کیسے چیک کروں؟' },
  suggestionOrder: { en: 'Where is my order?', ur: 'میرا آرڈر کہاں ہے؟' },
  suggestionGhee: { en: 'What is the price of desi ghee?', ur: 'دیسی گھی کی قیمت کیا ہے؟' },
  placeholder: { en: 'Type your question…', ur: 'اپنا سوال لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  composing: { en: 'Composing a response…', ur: 'جواب تیار کیا جا رہا ہے…' },
  demo: { en: 'Demo response', ur: 'ڈیمو جواب' },
  noResponse: { en: 'No response received. Please try again.', ur: 'کوئی جواب نہیں ملا۔ براہ کرم دوبارہ کوشش کریں۔' },
  tryAgain: { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  failed: { en: 'No response received.', ur: 'کوئی جواب نہیں ملا۔' },
};

interface Message {
  id: string;
  role: 'user' | 'bot';
  text: string;
  demo?: boolean;
  failed?: boolean;
}

let seq = 0;
const nextId = () => `m${Date.now()}_${seq++}`;


// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function ChatScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<FlatList<Message>>(null);

  const SUGGESTIONS = [STR.suggestionFreshness, STR.suggestionOrder, STR.suggestionGhee];

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => {
      listRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  useEffect(() => {
    if (messages.length > 0) scrollToEnd();
  }, [messages, scrollToEnd]);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || sending) return;
      setError(null);
      setInput('');
      const userMsg: Message = { id: nextId(), role: 'user', text: trimmed };
      setMessages((prev) => [...prev, userMsg]);
      setSending(true);
      try {
        const res = await askAssistant(trimmed);
        const botMsg: Message = {
          id: nextId(),
          role: 'bot',
          text: res.reply,
          demo: res.demo,
        };
        setMessages((prev) => [...prev, botMsg]);
      } catch (e) {
        if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
        const failMsg: Message = {
          id: nextId(),
          role: 'bot',
          text: '',
          failed: true,
        };
        setMessages((prev) => [...prev, failMsg]);
        setError(e instanceof Error ? e.message : t(STR.failed));
      } finally {
        setSending(false);
      }
    },
    [sending, t],
  );

  const retryLast = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      setMessages((prev) => prev.filter((m) => !m.failed));
      void send(lastUser.text);
    }
  }, [messages, send]);

  const renderItem = ({ item }: { item: Message }) => {
    if (item.failed) {
      return (
        <View style={[styles.bubble, { backgroundColor: c.redTint, borderWidth: 1, borderColor: c.fillRed }]}>
          <Text style={[styles.failedText, { color: c.redText }]}>{t(STR.noResponse)}</Text>
          <Pressable onPress={retryLast} style={[styles.retryBtn, { backgroundColor: c.fillYellow }]}>
            <Text style={[styles.retryText, { color: c.onSecondary }]}>{t(STR.tryAgain)}</Text>
          </Pressable>
        </View>
      );
    }
    const isUser = item.role === 'user';
    return (
      <View style={[styles.bubble, isUser ? { backgroundColor: c.primary, borderBottomRightRadius: 4, alignSelf: 'flex-end', borderWidth: 1, borderColor: c.secondary } : { backgroundColor: c.surfaceAlt, borderBottomLeftRadius: 4, borderWidth: 1, borderColor: c.border, alignSelf: 'flex-start' }]}>
        <Text style={[styles.msgText, { color: isUser ? c.white : c.text }]}>{item.text}</Text>
        {item.demo ? (
          <View style={[styles.demoPill, { backgroundColor: c.yellowTint, borderColor: c.secondary }]}>
            <Text style={[styles.demoTag, { color: c.yellowText }]}>{t(STR.demo)}</Text>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Screen title={t(STR.title)} subtitle={t(STR.subtitle)} backgroundColor={c.background}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        {messages.length === 0 ? (
          <View style={[styles.empty, { backgroundColor: c.greenTint, borderWidth: 1, borderColor: c.border, borderRadius: 20, margin: 16, padding: 24 }]}>
            <FarmerBanner kind="farm" height={120} />
            <Text style={[styles.emptyTitle, { color: c.greenText }]}>{t(STR.emptyTitle)}</Text>
            <Text style={[styles.emptyBody, { color: c.textMuted }]}>
              {t(STR.emptyBody)}
            </Text>
            {SUGGESTIONS.map((s) => (
              <Pressable key={s.en} style={[styles.suggestion, { backgroundColor: c.blueTint, borderColor: c.gBlue }]} onPress={() => void send(t(s))}>
                <Text style={[styles.suggestionText, { color: c.blueText }]}>{t(s)}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            renderItem={renderItem}
            contentContainerStyle={styles.list}
            onContentSizeChange={scrollToEnd}
          />
        )}

        {sending ? (
          <View style={styles.typing}>
            <ActivityIndicator size="small" color={c.greenText} />
            <Text style={[styles.typingText, { color: c.textMuted }]}>{t(STR.composing)}</Text>
          </View>
        ) : null}

        <ErrorPopup visible={!!error && messages.length === 0} message={error} onClose={() => setError(null)} />

        <View style={[styles.inputRow, { borderTopColor: c.line, backgroundColor: c.background }]}>
          <TextInput
            style={[styles.input, { backgroundColor: c.input, borderColor: c.border, color: c.text }]}
            value={input}
            onChangeText={setInput}
            placeholder={t(STR.placeholder)}
            placeholderTextColor={c.textMuted}
            multiline
            maxLength={2000}
            editable={!sending}
            onSubmitEditing={() => void send(input)}
          />
          <Pressable
            style={[styles.sendBtn, { backgroundColor: c.fillYellow }, (!input.trim() || sending) && styles.sendBtnDim]}
            onPress={() => void send(input)}
            disabled={!input.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator size="small" color={c.onSecondary} />
            ) : (
              <Text style={[styles.sendText, { color: c.onSecondary }]}>{t(STR.send)}</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingVertical: 12, gap: 10 },
  bubble: {
    maxWidth: '82%',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  msgText: { fontSize: 15, lineHeight: 22, fontFamily: 'BricolageGrotesque_400Regular' },
  demoPill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  demoTag: {
    fontSize: 11,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  failedText: { fontSize: 14 },
  retryBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  retryText: { fontSize: 13, fontWeight: '700' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'stretch', paddingHorizontal: 24 },
  emptyTitle: {
    fontSize: 22,
    fontFamily: 'BricolageGrotesque_700Bold',
    marginBottom: 8,
    textAlign: 'center' },
  emptyBody: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 20,
  },
  suggestion: {
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  suggestionText: { fontSize: 14, fontFamily: 'BricolageGrotesque_400Regular' },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  typingText: { fontSize: 13, fontStyle: 'italic' },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    maxHeight: 120,
    fontFamily: 'BricolageGrotesque_400Regular' },
  sendBtn: {
    borderRadius: 18,
    paddingHorizontal: 20,
    paddingVertical: 13,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 88,
  },
  sendBtnDim: { opacity: 0.5 },
  sendText: {
    fontSize: 15,
    fontFamily: 'BricolageGrotesque_700Bold' },
});
