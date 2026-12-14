// HomeHeroCard — screenshot hero: farm picture right, "Fresh milk,
// tested today", amber Shop now, IoT/Hygienic/Farm-fresh badges.
// "today" only claimed when a real batch was AI-tested today.
import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
const HERO = require('../../../frontend/assets/products/cow-milk.png');
const STR = {
  titleToday: { en: 'Fresh milk,\ntested today', ur: 'تازہ دودھ،\nآج جانچا ہوا' },
  titleGeneric: { en: 'Fresh milk,\nAI-tested', ur: 'تازہ دودھ،\nAI سے جانچا ہوا' },
  cta: { en: 'Shop now', ur: 'ابھی خریدیں' },
  iot: { en: 'IoT tested', ur: 'IoT جانچ' },
  hygienic: { en: 'Hygienic', ur: 'صاف ستھرا' },
  farmFresh: { en: 'Farm fresh', ur: 'فارم تازہ' },
};
type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) => StyleSheet.create({
  card: { borderRadius:20, marginHorizontal:16, marginTop:14, backgroundColor:c.band, overflow:'hidden', borderWidth:1, borderColor:c.sectionBorder, minHeight:168, shadowColor:c.primaryDeep, shadowOpacity:0.12, shadowRadius:10, shadowOffset:{width:0,height:4}, elevation:4 },
  img: { position:'absolute', right:0, top:0, bottom:0, width:'48%' },
  gloss: { position:'absolute', top:0, left:0, right:0, height:'22%', backgroundColor:c.gloss },
  content: { padding:18, maxWidth:'62%' },
  // c.text, not primaryDeep: on the dark band primaryDeep is ~1.3:1.
  title: { fontSize:25, lineHeight:30, color:c.text, fontFamily:'BricolageGrotesque_700Bold' },
  cta: { alignSelf:'flex-start', backgroundColor:c.accent, borderRadius:10, paddingHorizontal:20, paddingVertical:10, marginTop:14, borderBottomWidth:3, borderBottomColor:c.crimsonDeep },
  ctaText: { fontSize:14, color:c.onSecondary, fontFamily:'BricolageGrotesque_700Bold' },
  badges: { flexDirection:'row', gap:14, marginTop:14 },
  badge: { alignItems:'center', gap:2 },
  badgeText: { fontSize:9, color:c.text, fontFamily:'BricolageGrotesque_600SemiBold' },
});
export function HomeHeroCard({ testedToday, onShopPress }: { testedToday:number; onShopPress:()=>void }) {
  const { colors:c } = useTheme(); const { t } = useLanguage(); const s = makeStyles(c);
  const count = Number.isFinite(testedToday) && testedToday>0 ? Math.floor(testedToday) : 0;
  const badges = [ {icon:'wifi-outline',label:t(STR.iot)}, {icon:'shield-checkmark-outline',label:t(STR.hygienic)}, {icon:'leaf-outline',label:t(STR.farmFresh)} ] as const;
  return (
    <Pressable accessibilityRole="button" onPress={onShopPress} style={({pressed})=>[s.card, pressed&&{opacity:0.92}]}>
      <Image source={HERO} style={s.img} resizeMode="contain" accessibilityLabel="Fresh milk bottle on a farm" />
      <View style={s.gloss} />
      <View style={s.content}>
        <Text style={s.title}>{count>0 ? t(STR.titleToday) : t(STR.titleGeneric)}</Text>
        <View style={s.cta}><Text style={s.ctaText}>{t(STR.cta)}</Text></View>
        <View style={s.badges}>
          {badges.map(b=>(<View key={b.label} style={s.badge}><Ionicons name={b.icon} size={16} color={c.greenText} /><Text style={s.badgeText}>{b.label}</Text></View>))}
        </View>
      </View>
    </Pressable>
  );
}
