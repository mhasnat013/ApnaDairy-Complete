// REDESIGN v2 (2026-12-04): premium restyle — theme tokens via useTheme(),
// EN/UR strings via useLanguage(). Logic, routes, service calls unchanged.
// AI Assistant chat tab: simple question-and-answer help for the farmer.
// The reply comes from the backend endpoint /api/v1/farmer/assistant —
// nothing here is generated on the device.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Screen } from '../../../src/components/common/Screen';
import { useTheme } from '../../../src/theme/ThemeContext';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { askAssistant } from '../../../src/services/assistantService';

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'ApnaDairy Assistant', ur: 'اپنا ڈیری اسسٹنٹ' },
  typeQuestion: { en: 'Type your question', ur: 'اپنا سوال لکھیں' },
  send: { en: 'Send', ur: 'بھیجیں' },
  greeting: { en: 'Hello! I am the ApnaDairy Assistant. Ask me how to register with a manager, sell your milk, or how the AI price works.', ur: 'ہیلو! میں اپنا ڈیری اسسٹنٹ ہوں۔ مجھ سے پوچھیں کہ مینیجر کے ساتھ رجسٹر کیسے ہوں، دودھ کیسے بیچیں، یا اے آئی قیمت کیسے بنتی ہے۔' },
  s1: { en: 'How do I register with a manager?', ur: 'میں مینیجر کے ساتھ کیسے رجسٹر ہوں؟' },
  s2: { en: 'How is the AI price calculated?', ur: 'اے آئی قیمت کیسے بنتی ہے؟' },
  s3: { en: 'How do I get verified?', ur: 'میں تصدیق کیسے کرواؤں؟' },
  errorText: { en: 'Could not reach the assistant. Please try again.', ur: 'اسسٹنٹ سے رابطہ نہیں ہو سکا۔ براہ کرم دوبارہ کوشش کریں۔' },
};


interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

// Greeting / suggestions / error live in STR (translated at render); the
// backend's own reply suggestions stay as the backend sends them.

let nextId = 0;
function makeId() {
  nextId += 1;
  return `msg-${nextId}`;
}

export default function AssistantScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: makeId(), role: 'assistant', text: t(STR.greeting) },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>([t(STR.s1), t(STR.s2), t(STR.s3)]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const scrollToBottom = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, sending, scrollToBottom]);

  const send = useCallback(
    async (text: string) => {
      const question = text.trim();
      if (!question || sending) return;
      setInput('');
      setSuggestions([]);
      setSending(true);
      setMessages((prev) => [
        ...prev,
        { id: makeId(), role: 'user', text: question },
      ]);
      try {
        const answer = await askAssistant(question);
        setMessages((prev) => [
          ...prev,
          { id: makeId(), role: 'assistant', text: answer.reply },
        ]);
        setSuggestions(answer.suggestions);
      } catch {
        // The input stays usable; the failure is shown honestly as a reply.
        setMessages((prev) => [
          ...prev,
          { id: makeId(), role: 'assistant', text: t(STR.errorText) },
        ]);
      } finally {
        setSending(false);
      }
    },
    [sending],
  );

  const renderItem = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === 'user';
    return (
      <View
        style={[S.messageRow, isUser ? S.userRow : S.assistantRow]}
      >
        {!isUser ? (
          <Text style={S.assistantLabel}>{t(STR.title)}</Text>
        ) : null}
        <View
          style={[
            S.bubble,
            isUser ? S.userBubble : S.assistantBubble,
          ]}
        >
          <Text
            style={[S.bubbleText, isUser ? S.userText : S.assistantText]}
          >
            {item.text}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <Screen title={t(STR.title)}>
      <KeyboardAvoidingView
        style={S.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={S.list}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            sending ? (
              <View style={[S.messageRow, S.assistantRow]}>
                <Text style={S.assistantLabel}>{t(STR.title)}</Text>
                <View style={[S.bubble, S.assistantBubble]}>
                  <Text style={[S.bubbleText, S.assistantText]}>
                    …
                  </Text>
                </View>
              </View>
            ) : null
          }
        />
        {suggestions.length > 0 && !sending ? (
          <View style={S.chipsRow}>
            {suggestions.map((s) => (
              <TouchableOpacity
                key={s}
                style={S.chip}
                onPress={() => send(s)}
                activeOpacity={0.7}
              >
                <Text style={S.chipText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        <View style={S.inputRow}>
          <TextInput
            style={S.input}
            value={input}
            onChangeText={setInput}
            placeholder={t(STR.typeQuestion)}
            placeholderTextColor={c.textMuted}
            returnKeyType="send"
            onSubmitEditing={() => send(input)}
            editable={!sending}
          />
          <TouchableOpacity
            style={[
              S.sendButton,
              (!input.trim() || sending) && S.sendButtonDisabled,
            ]}
            onPress={() => send(input)}
            disabled={!input.trim() || sending}
            activeOpacity={0.7}
          >
            <Text style={S.sendText}>{t(STR.send)}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  keyboard: { flex: 1 },
  list: { paddingVertical: 12 },
  messageRow: { marginBottom: 12, maxWidth: '85%' },
  userRow: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  assistantRow: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  assistantLabel: {
    fontSize: 11,
    color: c.textMuted,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    marginBottom: 4,
  },
  bubble: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  userBubble: { backgroundColor: c.primary },
  assistantBubble: { backgroundColor: c.surface },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  userText: { color: c.surface, fontFamily: 'BricolageGrotesque_400Regular' },
  assistantText: { color: c.text, fontFamily: 'BricolageGrotesque_400Regular' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  chip: {
    backgroundColor: c.amberTint,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: {
    color: c.text,
    fontSize: 13,
    fontFamily: 'BricolageGrotesque_600SemiBold',
  },
  inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  input: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
    borderWidth: 1,
    borderColor: c.line,
  },
  sendButton: {
    width: 52,
    height: 56,
    borderRadius: 26,
    backgroundColor: c.crimson,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  sendButtonDisabled: { opacity: 0.5 },
  sendText: {
    color: c.surface,
    fontSize: 12,
    fontFamily: 'BricolageGrotesque_600SemiBold',
  },
});
