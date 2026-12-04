// REDESIGN v4 (2026-12-04): WHATSAPP-STYLE rebuild — UI ONLY.
// Chat header with bot avatar + name + Online status, chat bubbles
// (user right on forest green, bot left on a tinted surface with its own
// avatar), suggestion chips above a rounded messenger input bar, round
// amber send button, and a three-dot typing indicator while the reply
// loads. The backend call is UNCHANGED: askAssistant() ->
// POST /api/v1/farmer/assistant, same reply + suggestions. Nothing here
// is generated on the device and no bot reply is faked.
// AI Assistant chat tab: simple question-and-answer help for the farmer.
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
import { useGradient, useAmberGradient } from '../../../src/theme/gradient';
import { useLanguage } from '../../../src/i18n/LanguageContext';
import { askAssistant } from '../../../src/services/assistantService';

// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. c.surface is white in light mode but deep green (#0f4d36) in dark
// mode, so it cannot be used as text on a green fill.
const WHITE = '#ffffff'; // == c.white (theme token) — module-level StyleSheet cannot call useTheme

// User-visible strings (English + Urdu) for this screen.
const STR = {
  title: { en: 'ApnaDairy Assistant', ur: 'اپنا ڈیری اسسٹنٹ' },
  online: { en: 'Online', ur: 'آن لائن' },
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

/** Small amber bot avatar: "A" on amber, dark-green letter (6.0:1). */
function BotAvatar({ size = 36 }: { size?: number }): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={[S.botAvatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[S.botAvatarText, { fontSize: size * 0.5 }]}>A</Text>
    </View>
  );
}

/** Three-dot typing indicator inside a bot bubble. */
function TypingDots(): React.JSX.Element {
  const { colors: c } = useTheme();
  const S = makeStyles(c);
  return (
    <View style={S.typingDots}>
      <View style={S.typingDot} />
      <View style={S.typingDot} />
      <View style={S.typingDot} />
    </View>
  );
}

export default function AssistantScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const gradient = useGradient();
  const amberGradient = useAmberGradient();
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
    if (isUser) {
      return (
        <View style={[S.messageRow, S.userRow]}>
          <View style={[S.bubble, S.userBubble]}>
            <Text style={[S.bubbleText, S.userText]}>
              {item.text}
            </Text>
          </View>
        </View>
      );
    }
    return (
      <View style={[S.messageRow, S.assistantRow]}>
        <BotAvatar size={32} />
        <View style={[S.bubble, S.assistantBubble]}>
          <Text style={[S.bubbleText, S.assistantText]}>
            {item.text}
          </Text>
        </View>
      </View>
    );
  };

  // No Screen title: the chat header below IS the title (avatar + name +
  // Online), WhatsApp-style. Screen still provides the themed background.
  return (
    <Screen>
      <KeyboardAvoidingView
        style={S.keyboard}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
      >
        {/* Chat header: bot identity, always visible */}
        <View style={[S.chatHeader, gradient]}>
          <BotAvatar size={44} />
          <View style={S.chatHeaderText}>
            <Text style={S.chatHeaderName}>{t(STR.title)}</Text>
            <View style={S.onlineRow}>
              <View style={S.onlineDot} />
              <Text style={S.onlineText}>{t(STR.online)}</Text>
            </View>
          </View>
        </View>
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
                <BotAvatar size={32} />
                <View style={[S.bubble, S.assistantBubble]}>
                  <TypingDots />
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
            accessibilityLabel={t(STR.typeQuestion)}
          />
          <TouchableOpacity
            style={[
              S.sendButton,
              amberGradient,
              (!input.trim() || sending) && S.sendButtonDisabled,
            ]}
            onPress={() => send(input)}
            disabled={!input.trim() || sending}
            activeOpacity={0.7}
            accessibilityLabel={t(STR.send)}
          >
            <Text style={S.sendArrow}>→</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  keyboard: { flex: 1 },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  chatHeaderText: { marginLeft: 12, flex: 1 },
  chatHeaderName: {
    fontSize: 17,
    color: WHITE,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  onlineRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.success },
  onlineText: {
    fontSize: 13,
    color: c.chatTint,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    marginLeft: 6,
  },
  botAvatar: {
    backgroundColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  botAvatarText: {
    color: c.primaryDeep,
    fontFamily: 'BricolageGrotesque_800ExtraBold',
  },
  list: { paddingVertical: 12 },
  messageRow: { marginBottom: 12, maxWidth: '88%' },
  userRow: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  assistantRow: { alignSelf: 'flex-start', alignItems: 'flex-start', flexDirection: 'row' },
  bubble: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10 },
  userBubble: {
    backgroundColor: c.primary,
    borderBottomRightRadius: 6,
    elevation: 1,
    shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  assistantBubble: {
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    borderBottomLeftRadius: 6,
    marginLeft: 8,
    flexShrink: 1,
  },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  userText: { color: WHITE, fontFamily: 'BricolageGrotesque_400Regular' },
  assistantText: { color: c.text, fontFamily: 'BricolageGrotesque_400Regular' },
  typingDots: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  typingDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: c.textMuted,
    marginRight: 4,
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 },
  chip: {
    backgroundColor: c.amberTint,
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    marginBottom: 8,
  },
  chipText: {
    color: c.accentText,
    fontSize: 13,
    fontFamily: 'BricolageGrotesque_600SemiBold',
  },
  inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  input: {
    flex: 1,
    backgroundColor: c.surfaceAlt,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 13,
    fontSize: 15,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
    borderWidth: 1,
    borderColor: c.border,
  },
  sendButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    elevation: 3,
    shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  sendButtonDisabled: { opacity: 0.5 },
  sendArrow: {
    color: c.primaryDeep,
    fontSize: 22,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
});
