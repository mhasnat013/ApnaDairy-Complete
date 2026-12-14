// CompactHeader — compact customer home header: time-aware greeting,
// verification chip and the small square brand mark. No big logo, no
// tagline, no profile data dump (email/phone live on the Profile tab).
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { IconMark } from '@shared/components/common/IconMark';
import { StatusBadge } from '@shared/components/common/StatusBadge';

const STR = {
  morning: { en: 'Good morning', ur: 'صبح بخیر' },
  afternoon: { en: 'Good afternoon', ur: 'دوپہر بخیر' },
  evening: { en: 'Good evening', ur: 'شام بخیر' },
  verified: { en: 'Verified', ur: 'تصدیق شدہ' },
  unverified: { en: 'Unverified', ur: 'غیر تصدیق شدہ' },
  verifyHint: {
    en: 'Complete verification to start ordering fresh milk.',
    ur: 'تازہ دودھ آرڈر کرنے کے لیے اپنی تصدیق مکمل کریں۔',
  },
};

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { marginHorizontal: 16, marginTop: 12, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 20, backgroundColor: c.primaryDeep, borderBottomWidth: 3, borderBottomColor: c.secondary, shadowColor: '#173a28', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    textCol: { flex: 1 },
    greeting: {
      fontSize: 21,
      color: c.white,
      fontFamily: 'BricolageGrotesque_700Bold',
    },
    hint: {
      fontSize: 13,
      color: c.chatTint,
      marginTop: 8,
      fontFamily: 'BricolageGrotesque_400Regular',
    },
  });

interface Props {
  name: string | null;
  isVerified: boolean;
}

/** Compact home header: square mark + "Good morning, Bilal" + chip. */
export function CompactHeader({ name, isVerified }: Props) {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const s = makeStyles(c);
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? STR.morning : hour < 17 ? STR.afternoon : STR.evening);
  const firstName =
    typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0] : '';
  return (
    <View style={s.wrap}>
      <View style={[s.row, isRTL && { flexDirection: 'row-reverse' }]}>
        <IconMark size={52} />
        <View style={s.textCol}>
          <Text style={s.greeting} numberOfLines={1}>
            {firstName ? `${greeting}, ${firstName}` : greeting}
          </Text>
        </View>
        <StatusBadge
          status={isVerified ? 'APPROVED' : 'PENDING'}
          label={isVerified ? t(STR.verified) : t(STR.unverified)}
        />
      </View>
      {!isVerified ? <Text style={s.hint}>{t(STR.verifyHint)}</Text> : null}
    </View>
  );
}
