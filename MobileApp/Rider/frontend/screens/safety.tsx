// Rider Safety — inDrive-style safety centre, real guidance only:
// emergency numbers (Pakistan Rescue 1122 / Police 15), delivery safety
// tips, and the app's own protections (delivery code, chat purge).
import React from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { RiderScreen, SectionTitle, Gloss } from '@rider/components/RiderChrome';

const STR = {
  title: { en: 'Safety', ur: 'حفاظت' },
  subtitle: { en: 'Stay safe on every delivery', ur: 'ہر ڈیلیوری پر محفوظ رہیں' },
  emergency: { en: 'Emergency', ur: 'ایمرجنسی' },
  rescue: { en: 'Rescue 1122', ur: 'ریسکیو 1122' },
  police: { en: 'Police 15', ur: 'پولیس 15' },
  callNow: { en: 'Tap to call', ur: 'کال کے لیے دبائیں' },
  tips: { en: 'Safety tips', ur: 'حفاظتی مشورے' },
  tip1: { en: 'Wear your helmet on every ride, even short ones.', ur: 'ہر رائیڈ پر ہیلمٹ پہنیں، چھوٹی رائیڈ پر بھی۔' },
  tip2: { en: 'Do not use your phone while riding. Stop safely first.', ur: 'رائیڈ کے دوران فون استعمال نہ کریں۔ پہلے محفوظ جگہ رکیں۔' },
  tip3: { en: 'Check the milk seal and order before leaving the shop.', ur: 'دکان سے نکلنے سے پہلے دودھ کی سیل اور آرڈر چیک کریں۔' },
  tip4: { en: 'Hand over only after the customer gives the delivery code.', ur: 'آرڈر صرف تب دیں جب کسٹمر ڈیلیوری کوڈ بتائے۔' },
  tip5: { en: 'If a place feels unsafe, leave and inform the manager in chat.', ur: 'اگر جگہ غیر محفوظ لگے تو واپس آ جائیں اور چیٹ میں مینجر کو بتائیں۔' },
  protections: { en: 'Your protections in ApnaDairy', ur: 'اپنا ڈیری میں آپ کی حفاظت' },
  prot1: { en: 'Chat closes and is not saved after delivery completes.', ur: 'ڈیلیوری مکمل ہونے کے بعد چیٹ بند ہو جاتی ہے اور محفوظ نہیں رہتی۔' },
  prot2: { en: 'Your live location is shared only during an active delivery.', ur: 'آپ کی لائیو لوکیشن صرف جاری ڈیلیوری کے دوران شیئر ہوتی ہے۔' },
  prot3: { en: 'Your documents are seen only by SuperAdmin for verification.', ur: 'آپ کے دستاویزات صرف تصدیق کے لیے سپر ایڈمن دیکھتا ہے۔' },
};

export default function RiderSafetyScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();

  const callCard = (label: string, number: string, tint: string, hue: string, ink: string) => (
    <Pressable
      onPress={() => void Linking.openURL(`tel:${number}`)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1, backgroundColor: tint, borderColor: hue, borderWidth: 1, borderRadius: 20,
        padding: 16, overflow: 'hidden', opacity: pressed ? 0.85 : 1,
      })}
    >
      <Gloss />
      <Ionicons name="call" size={26} color={ink} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: ink, marginTop: 8 }}>{label}</Text>
      <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>{t(STR.callNow)}</Text>
    </Pressable>
  );

  const row = (icon: React.ComponentProps<typeof Ionicons>['name'], text: string, i: number) => (
    <View
      key={text}
      style={{
        flexDirection: isRTL ? 'row-reverse' : 'row', gap: 12, alignItems: 'flex-start',
        backgroundColor: [c.greenTint, c.blueTint, c.yellowTint, c.redTint][i % 4],
        borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden',
      }}
    >
      <Gloss />
      <Ionicons name={icon} size={24} color={c.primary} />
      <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, lineHeight: 22, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
        {text}
      </Text>
    </View>
  );

  return (
    <RiderScreen title={t(STR.title)} subtitle={t(STR.subtitle)} backFallback="/(rider)/home">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 32 }}>
        <SectionTitle>{t(STR.emergency)}</SectionTitle>
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 12 }}>
          {callCard(t(STR.rescue), '1122', c.redTint, c.gRed, c.redText)}
          {callCard(t(STR.police), '15', c.blueTint, c.gBlue, c.blueText)}
        </View>
        <SectionTitle>{t(STR.tips)}</SectionTitle>
        {[STR.tip1, STR.tip2, STR.tip3, STR.tip4, STR.tip5].map((s, i) => row('shield-checkmark-outline', t(s), i))}
        <SectionTitle>{t(STR.protections)}</SectionTitle>
        {[STR.prot1, STR.prot2, STR.prot3].map((s, i) => row('lock-closed-outline', t(s), i + 1))}
      </ScrollView>
    </RiderScreen>
  );
}
