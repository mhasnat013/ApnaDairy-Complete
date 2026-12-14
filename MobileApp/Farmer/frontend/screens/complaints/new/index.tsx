// REDESIGN v4 (2026-12-04): contrast rebuild — tinted chips + input on
// sand, not bare white. Logic, routes, service calls unchanged.
// New complaint: category chips, message input, submit to the backend.
import React, { useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@shared/components/common/Screen';
import { FarmerBanner } from '@farmer/components/FarmerBits';
import { AppButton } from '@shared/components/common/AppButton';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { createComplaint } from '@farmer/services/engagementService';

// Ink label on yellow fills (Google yellow #e2a93b) — same in both modes;
// the palette contract has no ink token, so this local const is the label colour.
const INK = '#14231a';


// User-visible strings (English + Urdu) for this screen.
const STR = {
  placeholder: { en: 'Describe the issue in detail...', ur: 'مسئلہ تفصیل سے بیان کریں…' },
  newComplaint: { en: 'New complaint', ur: 'نئی شکایت' },
  subtitle: { en: 'We will hear you out', ur: 'ہم آپ کی بات سنیں گے' },
  selectCategory: { en: 'Select a category', ur: 'زمرہ منتخب کریں' },
  describe: { en: 'Describe your issue', ur: 'اپنا مسئلہ بیان کریں' },
  hint: { en: 'Write at least 10 characters so we can help you better.', ur: 'کم از کم 10 حروف لکھیں تاکہ ہم بہتر مدد کر سکیں۔' },
  submit: { en: 'Submit', ur: 'جمع کرائیں' },
  catPayment: { en: 'Payment', ur: 'ادائیگی' },
  catManager: { en: 'Manager', ur: 'مینجر' },
  catApp: { en: 'App', ur: 'ایپ' },
  catOther: { en: 'Other', ur: 'دیگر' },
};


// LOCAL TOKEN — hoisted: shared c.white token now lives in src/theme/colors.ts;
// as a shared `white` token: pure white text on coloured fills in BOTH
// modes. (THEME 2026-12-09: the active chip is gold now, so its label
// is c.primaryDeep, not white — white on amber is 2.1:1.)

/** Available complaint categories (STR keys). */
const CATEGORIES = ['catPayment', 'catManager', 'catApp', 'catOther'] as const;

/** New complaint screen. */
export default function NewComplaintScreen() {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const S = makeStyles(c);
  const router = useRouter();
  const [category, setCategory] = useState('Payment'); // stored category value (backend-facing, stays English)
  const [message, setMessage] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const messageError = touched && message.trim().length < 10 ? 'Message must be at least 10 characters' : null;
  const canSubmit = category.length > 0 && message.trim().length >= 10 && !submitting;

  /** Submit the complaint, then return to the list with a success flag. */
  async function handleSubmit() {
    setTouched(true);
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await createComplaint(category, message.trim());
      router.replace({ pathname: '/complaints', params: { created: '1' } });
    } catch {
      setSubmitError('Could not submit your complaint. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen title={t(STR.newComplaint)} subtitle={t(STR.subtitle)}>
      <ScrollView contentContainerStyle={S.body} keyboardShouldPersistTaps="handled">
        <FarmerBanner kind="shop" title={t(STR.newComplaint)} subtitle={t(STR.subtitle)} height={110} />
        <Text style={S.label}>{t(STR.selectCategory)}</Text>
        <View style={S.chips}>
          {CATEGORIES.map((ck) => (
            <Pressable
              key={ck}
              onPress={() => setCategory(t(STR[ck]))}
              style={[S.chip, category === t(STR[ck]) && S.chipActive]}
            >
              <Text style={[S.chipText, category === t(STR[ck]) && S.chipTextActive]}>{t(STR[ck])}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={S.label}>{t(STR.describe)}</Text>
        <Text style={S.hint}>{t(STR.hint)}</Text>
        <TextInput
          style={S.input}
          multiline
          numberOfLines={5}
          placeholder={t(STR.placeholder)}
          placeholderTextColor={c.textMuted}
          value={message}
          onChangeText={setMessage}
          onBlur={() => setTouched(true)}
          textAlignVertical="top"
        />
        {messageError && <Text style={S.fieldError}>{messageError}</Text>}

        {submitError && <Text style={S.fieldError}>{submitError}</Text>}

        <View style={S.submit}>
          <AppButton label={t(STR.submit)} onPress={handleSubmit} loading={submitting} disabled={!canSubmit} />
        </View>
      </ScrollView>
    </Screen>
  );
}

const makeStyles = (c: ReturnType<typeof useTheme>['colors']) => StyleSheet.create({
  body: { paddingBottom: 24 },
  label: {
    fontSize: 16,
    color: c.text,
    marginTop: 20,
    marginBottom: 4,
    fontFamily: 'BricolageGrotesque_700Bold',
  },
  hint: {
    fontSize: 13,
    color: c.textMuted,
    fontFamily: 'BricolageGrotesque_400Regular',
    marginBottom: 10,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    borderWidth: 2,
    borderColor: c.line,
    borderRadius: 999,
    paddingHorizontal: 20,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.redTint,
  },
  chipActive: { borderColor: c.gYellow, backgroundColor: c.fillYellow },
  chipText: { fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_600SemiBold' },
  chipTextActive: { color: INK, fontFamily: 'BricolageGrotesque_700Bold' },
  input: {
    backgroundColor: c.yellowTint,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.line,
    padding: 16,
    fontSize: 16,
    color: c.text,
    fontFamily: 'BricolageGrotesque_400Regular',
    minHeight: 140,
  },
  fieldError: { color: c.redText, fontSize: 13, marginTop: 8, fontFamily: 'BricolageGrotesque_600SemiBold' },
  submit: { marginTop: 24 },
});
