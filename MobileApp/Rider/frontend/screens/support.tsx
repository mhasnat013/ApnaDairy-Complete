// Rider Support — real help routes only: order chat (customer + manager),
// notifications, documents/verification, profile settings. No fake
// helpline number is invented; emergency numbers live on Safety.
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { RiderScreen, SectionTitle, Gloss } from '@rider/components/RiderChrome';

const STR = {
  title: { en: 'Support', ur: 'مدد' },
  subtitle: { en: 'Help with your deliveries and account', ur: 'ڈیلیوری اور اکاؤنٹ میں مدد' },
  chat: { en: 'Order chat', ur: 'آرڈر چیٹ' },
  chatBody: { en: 'Talk to the customer and shop manager on your active order.', ur: 'جاری آرڈر پر کسٹمر اور دکان کے مینجر سے بات کریں۔' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  notificationsBody: { en: 'Ride assignments and delivery updates.', ur: 'رائیڈ کی تفویض اور ڈیلیوری اپڈیٹس۔' },
  verification: { en: 'Verification status', ur: 'تصدیق کی حالت' },
  verificationBody: { en: 'Check approval and document status.', ur: 'منظوری اور دستاویزات کی حالت دیکھیں۔' },
  documents: { en: 'My documents', ur: 'میرے دستاویزات' },
  documentsBody: { en: 'CNIC, licence, bike papers and selfie.', ur: 'شناختی کارڈ، لائسنس، بائیک کے کاغذات اور سیلفی۔' },
  safety: { en: 'Safety & emergency', ur: 'حفاظت اور ایمرجنسی' },
  safetyBody: { en: 'Rescue 1122, Police 15 and safety tips.', ur: 'ریسکیو 1122، پولیس 15 اور حفاظتی مشورے۔' },
  settings: { en: 'Settings', ur: 'ترتیبات' },
  settingsBody: { en: 'Phone, WhatsApp, bike, language and dark mode.', ur: 'فون، واٹس ایپ، بائیک، زبان اور ڈارک موڈ۔' },
  faq: { en: 'Common questions', ur: 'عام سوالات' },
  q1: { en: 'When do I get paid?', ur: 'ادائیگی کب ملتی ہے؟' },
  a1: { en: 'Your delivery-fee earnings are shown on Performance. Rider payout rules are set by the shop manager.', ur: 'آپ کی ڈیلیوری فیس کی کمائی کارکردگی میں دکھتی ہے۔ ادائیگی کے اصول دکان کا مینجر طے کرتا ہے۔' },
  q2: { en: 'Customer is not answering?', ur: 'کسٹمر جواب نہیں دے رہا؟' },
  a2: { en: 'Message in order chat, then inform the manager. Do not leave the order unattended.', ur: 'آرڈر چیٹ میں پیغام بھیجیں، پھر مینجر کو بتائیں۔ آرڈر لاوارث نہ چھوڑیں۔' },
  q3: { en: 'Wrong delivery code?', ur: 'ڈیلیوری کوڈ غلط ہے؟' },
  a3: { en: 'Ask the customer to read the code from their Rider tab. Never guess the code.', ur: 'کسٹمر سے کہیں کہ اپنے رائیڈر ٹیب سے کوڈ پڑھے۔ کوڈ کا اندازہ کبھی نہ لگائیں۔' },
};

export default function RiderSupportScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();

  const card = (
    icon: React.ComponentProps<typeof Ionicons>['name'],
    title: string, body: string, path: string, i: number,
  ) => (
    <Pressable
      key={title}
      onPress={() => router.push(path as never)}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => ({
        flexDirection: isRTL ? 'row-reverse' : 'row', gap: 14, alignItems: 'center',
        backgroundColor: [c.greenTint, c.blueTint, c.yellowTint, c.redTint][i % 4],
        borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12,
        overflow: 'hidden', opacity: pressed ? 0.85 : 1,
      })}
    >
      <Gloss />
      <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={24} color={c.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>{title}</Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2, textAlign: isRTL ? 'right' : 'left' }}>{body}</Text>
      </View>
      <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={20} color={c.textMuted} />
    </Pressable>
  );

  const faq = (q: string, a: string) => (
    <View key={q} style={{ backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>{q}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, lineHeight: 21, color: c.textMuted, marginTop: 4, textAlign: isRTL ? 'right' : 'left' }}>{a}</Text>
    </View>
  );

  return (
    <RiderScreen title={t(STR.title)} subtitle={t(STR.subtitle)} backFallback="/(rider)/home">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 32 }}>
        {card('chatbubbles-outline', t(STR.chat), t(STR.chatBody), '/(rider)/chats', 0)}
        {card('notifications-outline', t(STR.notifications), t(STR.notificationsBody), '/(rider)/notifications', 1)}
        {card('shield-checkmark-outline', t(STR.safety), t(STR.safetyBody), '/(rider)/safety', 2)}
        {card('checkmark-circle-outline', t(STR.verification), t(STR.verificationBody), '/(rider)/profile/verification', 3)}
        {card('document-text-outline', t(STR.documents), t(STR.documentsBody), '/(rider)/profile/documents', 0)}
        {card('settings-outline', t(STR.settings), t(STR.settingsBody), '/(rider)/profile', 1)}
        <SectionTitle>{t(STR.faq)}</SectionTitle>
        {faq(t(STR.q1), t(STR.a1))}
        {faq(t(STR.q2), t(STR.a2))}
        {faq(t(STR.q3), t(STR.a3))}
      </ScrollView>
    </RiderScreen>
  );
}
