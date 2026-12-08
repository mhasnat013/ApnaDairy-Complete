// Complaint detail: info + message thread + follow-up input.
import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Alert, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../../src/components/common/Screen';
import { Card } from '../../../../src/components/common/Card';
import { AppButton } from '../../../../src/components/common/AppButton';
import { useTheme } from '../../../../src/theme/ThemeContext';
import { useLanguage, type LangEntry } from '../../../../src/i18n/LanguageContext';
import { STR_COMMON } from '../../../../src/i18n/common';
import { friendlyErrorMessage } from '../../../../src/components/common/ErrorPopup';
import {
  getComplaint, postComplaintMessage, type Complaint,
} from '../../../../src/services/customer/accountService';
import { clearSession } from '../../../../src/api/client';

const STR: Record<string, LangEntry> = {
  title: { en: 'Complaint', ur: 'شکایت' },
  notFound: { en: 'Complaint not found.', ur: 'شکایت نہیں ملی۔' },
  messages: { en: 'Messages', ur: 'پیغامات' },
  noMessages: { en: 'No messages yet.', ur: 'ابھی کوئی پیغام نہیں ہے۔' },
  you: { en: 'You', ur: 'آپ' },
  support: { en: 'Support', ur: 'مدد' },
  followUpPh: { en: 'Write a follow-up message...', ur: 'اگلا پیغام لکھیں…' },
  send: { en: 'Send', ur: 'بھیجیں' },
  order: { en: 'Order', ur: 'آرڈر' },
};

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

// Complaint messages arrive as {sender, text, created_at} but alternate
// payloads store {from, at}: accept both, preferring the typed fields, so
// customer messages are not all rendered as "Support".
type RawComplaintMessage = { sender?: string; from?: string; text?: string; created_at?: string | null; at?: string | null };
function messageSender(m: RawComplaintMessage): string {
  return m.sender ?? m.from ?? '';
}

export default function ComplaintDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const styles = makeStyles(c);

  const load = useCallback(async () => {
    // Missing id used to return before setLoading(false), leaving the
    // spinner on screen forever.
    if (!id) {
      setLoading(false);
      return;
    }
    try {
      setComplaint(await getComplaint(id));
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setLoading(false);
    }
  }, [id, router, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const send = async () => {
    if (!message.trim() || !id) return;
    setSending(true);
    try {
      const msgs = await postComplaintMessage(id, message.trim());
      setComplaint((cmp) => (cmp ? { ...cmp, messages: msgs } : cmp));
      setMessage('');
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); } else { Alert.alert(t(STR_COMMON.error), friendlyErrorMessage(e)); }
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen title={t(STR.title)} subtitle={complaint?.subject || ''} backgroundColor={c.background}>
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={c.success} /></View>
      ) : !complaint ? (
        <View style={styles.center}><Text style={styles.empty}>{t(STR.notFound)}</Text></View>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
            <Card style={[styles.card, { backgroundColor: c.surface }]}>
              <Text style={styles.subject}>{complaint.subject}</Text>
              <Text style={styles.meta}>
                {complaint.category} • {(complaint.status ?? '').replace('_', ' ')}
                {complaint.order_id ? ` • ${t(STR.order)} ${complaint.order_id.slice(0, 8)}` : ''}
              </Text>
              <Text style={styles.desc}>{complaint.description}</Text>
            </Card>

            <Text style={styles.section}>{t(STR.messages)}</Text>
            {(complaint.messages ?? []).map((m, i) => {
              const raw = m as unknown as RawComplaintMessage;
              const mine = messageSender(raw) === 'customer';
              return (
                <View key={i} style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
                  <Text style={[styles.bubbleSender, mine ? styles.mineSender : styles.theirsSender]}>{mine ? t(STR.you) : t(STR.support)}</Text>
                  <Text style={[styles.bubbleText, mine ? styles.mineText : styles.theirsText]}>{raw.text}</Text>
                </View>
              );
            })}
            {(complaint.messages ?? []).length === 0 && (
              <Text style={styles.empty}>{t(STR.noMessages)}</Text>
            )}
          </ScrollView>
          <View style={styles.composer}>
            <TextInput
              style={styles.input}
              placeholder={t(STR.followUpPh)}
              placeholderTextColor={c.textMuted}
              value={message}
              onChangeText={setMessage}
              multiline
            />
            <AppButton label={t(STR.send)} onPress={send} loading={sending} disabled={!message.trim()} />
          </View>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

function makeStyles(c: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    flex: { flex: 1 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    scroll: { paddingBottom: 16 },
    card: { marginBottom: 16, borderWidth: 1, borderColor: c.border },
    subject: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    meta: { fontSize: 13, color: c.textMuted, marginTop: 4, textTransform: 'capitalize' },
    desc: { fontSize: 15, color: c.text, marginTop: 10, lineHeight: 22 },
    section: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 16, marginBottom: 12 },
    bubble: { borderRadius: 20, padding: 12, marginBottom: 8, maxWidth: '85%' },
    mine: { backgroundColor: c.primary, alignSelf: 'flex-end' },
    theirs: { backgroundColor: c.surface, alignSelf: 'flex-start', borderWidth: 1, borderColor: c.border },
    bubbleSender: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
    // Sender label: white on the green own-bubble, dark amber on the
    // surface reply bubble (raw amber reads 2.1:1 on light cards).
    mineSender: { color: c.white },
    theirsSender: { color: c.accentText },
    bubbleText: { fontSize: 15 },
    mineText: { color: c.white },
    theirsText: { color: c.text },
    empty: { textAlign: 'center', color: c.textMuted, marginVertical: 16, fontSize: 15 },
    composer: { paddingVertical: 12 },
    input: {
      backgroundColor: c.surfaceAlt, borderRadius: 16, padding: 14, marginBottom: 12,
      fontSize: 16, color: c.text, borderWidth: 1, borderColor: c.border, minHeight: 48,
    },
  });
}
