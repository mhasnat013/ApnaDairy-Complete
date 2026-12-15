// CompactHeader — screenshot-standard forest top bar: logo + ApnaDairy,
// location selector, notification bell. Unverified hint below when needed.
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { AppImage } from '@shared/components/common/AppImage';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
const LOGO = require('../../../frontend/assets/boot-bottle-v123.png');
const STR = {
  verifyHint: { en: 'Complete verification to start ordering fresh milk.', ur: 'تازہ دودھ آرڈر کرنے کے لیے اپنی تصدیق مکمل کریں۔' },
};
type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) => StyleSheet.create({
  bar: { flexDirection:'row', alignItems:'center', backgroundColor:c.primary, paddingHorizontal:16, paddingVertical:10, gap:8, borderBottomWidth:3, borderBottomColor:c.accent },
  logo: { width:34, height:34, borderRadius:17, backgroundColor:c.white },
  brand: { fontSize:19, color:c.white, fontFamily:'BricolageGrotesque_700Bold' },
  brandAmber: { color:c.accent },
  divider: { width:1, height:24, backgroundColor:'rgba(255,255,255,0.35)', marginHorizontal:4 },
  loc: { flexDirection:'row', alignItems:'center', gap:4, flexShrink:1 },
  locText: { fontSize:14, color:c.white, fontFamily:'BricolageGrotesque_600SemiBold' },
  spacer: { flex:1 },
  bell: { width:36, height:36, borderRadius:18, alignItems:'center', justifyContent:'center' },
  hint: { marginHorizontal:16, marginTop:10, fontSize:13, color:c.textMuted, fontFamily:'BricolageGrotesque_400Regular' },
});
interface Props { name: string|null; isVerified: boolean; city?: string|null; onLocation?: ()=>void; onBell?: ()=>void; }
export function CompactHeader({ isVerified, city, onLocation, onBell }: Props) {
  const { colors:c } = useTheme(); const { t, isRTL } = useLanguage(); const s = makeStyles(c);
  return (<View>
    <View style={[s.bar, isRTL && {flexDirection:'row-reverse'}]}>
      <AppImage source={LOGO} style={s.logo} resizeMode="contain" accessibilityLabel="ApnaDairy logo" />
      <Text style={s.brand}>Apna<Text style={s.brandAmber}>Dairy</Text></Text>
      <View style={s.divider} />
      <Pressable style={s.loc} onPress={onLocation} accessibilityRole="button">
        <Ionicons name="location" size={16} color={c.accent} />
        <Text style={s.locText} numberOfLines={1}>{city?.trim() ? city : 'Islamabad'}</Text>
        <Ionicons name="chevron-down" size={14} color={c.white} />
      </Pressable>
      <View style={s.spacer} />
      <Pressable style={s.bell} onPress={onBell} accessibilityRole="button" accessibilityLabel="Notifications">
        <Ionicons name="notifications-outline" size={22} color={c.white} />
      </Pressable>
    </View>
    {!isVerified ? <Text style={s.hint}>{t(STR.verifyHint)}</Text> : null}
  </View>);
}
