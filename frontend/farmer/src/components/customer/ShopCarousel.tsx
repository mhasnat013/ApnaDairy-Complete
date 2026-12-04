// ShopCarousel — horizontal shop cards for the customer home ("Nearby
// shops"). Same language as ManagerCard: initial avatar, centre name,
// city. Tapping a shop opens the marketplace filtered to that city,
// the same behaviour the old home used for its shop rows.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { ShopBadge } from '../common/ShopBadge';
import type { ManagerOut } from '../../types/customerModels';

const STR = {
  milkShop: { en: 'Milk shop', ur: 'دودھ کی دکان' },
  viewShop: { en: 'View shop ›', ur: 'دکان دیکھیں ›' },
};

interface Props {
  managers: ManagerOut[];
  onPress: (manager: ManagerOut) => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    row: { paddingHorizontal: 20, paddingVertical: 4, gap: 12 },
    card: {
      width: 180,
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 14,
      borderWidth: 1, borderColor: c.border,
      shadowColor: '#000',
      shadowOpacity: 0.05,
      shadowRadius: 8,
      elevation: 2,
    },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 10,
    },
    avatarText: { fontSize: 20, color: c.primary, fontFamily: 'BricolageGrotesque_700Bold' },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: { flexShrink: 1, fontSize: 15, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    city: {
      fontSize: 13,
      color: c.textMuted,
      marginTop: 2,
      fontFamily: 'BricolageGrotesque_400Regular',
    },
    view: {
      fontSize: 13,
      color: c.primary,
      fontFamily: 'BricolageGrotesque_700Bold',
      marginTop: 8,
    },
  });

/** Horizontal nearby-shop card rail. */
export function ShopCarousel({ managers, onPress }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const list = Array.isArray(managers) ? managers : [];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}>
      {list.map((m, i) => {
        const name =
          typeof m?.center_name === 'string' && m.center_name ? m.center_name : t(STR.milkShop);
        const city = typeof m?.city === 'string' && m.city ? m.city : null;
        return (
          <Pressable key={String(m.id ?? i)} onPress={() => onPress(m)} style={s.card}>
            <View style={s.avatar}>
              <Text style={s.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={s.nameRow}>
              <Text style={s.name} numberOfLines={1}>
                {name}
              </Text>
              <ShopBadge isVerified={m.is_verified} hasIot={m.has_iot_device} />
            </View>
            {city ? (
              <Text style={s.city} numberOfLines={1}>
                {city}
              </Text>
            ) : null}
            <Text style={s.view}>{t(STR.viewShop)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
