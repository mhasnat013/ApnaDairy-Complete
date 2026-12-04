// ManagerCard — area manager / shop row card for the home feed.
import React from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useLanguage } from '../../i18n/LanguageContext';

const STR = {
  milkShop: { en: 'Milk shop', ur: 'دودھ کی دکان' },
};

export interface HomeManager {
  id: string;
  center_name?: string | null;
  city?: string | null;
  distance_km?: number | null;
}

interface Props {
  manager: HomeManager;
  onPress?: () => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row', alignItems: 'center', backgroundColor: c.card,
      borderRadius: 20, padding: 14, marginHorizontal: 20, marginBottom: 10,
      borderWidth: 1, borderColor: c.border,
      shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    avatar: {
      width: 48, height: 48, borderRadius: 24, backgroundColor: c.surfaceAlt,
      alignItems: 'center', justifyContent: 'center', marginRight: 12,
    },
    avatarText: { fontSize: 20, color: c.primary, fontFamily: 'BricolageGrotesque_700Bold' },
    col: { flex: 1 },
    name: { fontSize: 16, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    sub: { fontSize: 13, color: c.textMuted, marginTop: 2, fontFamily: 'BricolageGrotesque_400Regular' },
    arrow: { fontSize: 24, color: c.textMuted, marginLeft: 8 },
  });

// FIX: a null manager crashed on .center_name, and a non-numeric distance
// rendered as "NaN km" (wrong data). Fall back to the shop placeholder.
// (manager is typed non-null, but the feed's nearby_managers entries are
// backend data and may be malformed.)
/** Single nearby-manager row. */
export function ManagerCard({ manager, onPress }: Props) {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const s = makeStyles(c);
  const name =
    typeof manager?.center_name === 'string' && manager.center_name ? manager.center_name : t(STR.milkShop);
  const city = typeof manager?.city === 'string' && manager.city ? manager.city : null;
  const distance =
    typeof manager?.distance_km === 'number' && Number.isFinite(manager.distance_km)
      ? `${manager.distance_km.toFixed(1)} km`
      : null;
  return (
    <Pressable onPress={onPress} style={s.card}>
      <View style={s.avatar}>
        <Text style={s.avatarText}>{name.slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={s.col}>
        <Text style={s.name} numberOfLines={1}>{name}</Text>
        <Text style={s.sub} numberOfLines={1}>
          {[city, distance].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <Text style={s.arrow}>›</Text>
    </Pressable>
  );
}
