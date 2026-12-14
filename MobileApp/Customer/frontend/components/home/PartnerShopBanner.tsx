// PartnerShopBanner — Home branding/marketing strip: an ad-style,
// auto-scrolling (left-to-right) carousel of REAL partner manager/shops.
//
// Data honesty: every card comes from existing backend payloads only —
// the home feed's nearby_managers plus the manager embedded on each
// catalogue product (see home.tsx derivation). There is no shop-logo or
// offer field in the API, so the card mark is the ApnaDairy bottle logo
// and the offer pill only appears when that shop has a real discounted
// product in the catalogue (max discount_pct); otherwise the pill shows
// the shop's real product count, or its type/city line carries the card.
// No invented shops, offers, ratings or distances.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { Logo } from '@shared/components/common/Logo';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import type { ManagerOut } from '@customer/types/customerModels';

export interface PartnerShop {
  manager: ManagerOut;
  /** Highest real discount_pct among this shop's catalogue products. */
  maxDiscountPct: number;
  /** How many of this shop's products are in the loaded catalogue. */
  productCount: number;
}

const STR = {
  title: { en: 'Our partner shops', ur: 'ہماری شراکت دار دکانیں' },
  subtitle: {
    en: 'Verified dairy shops near you, on ApnaDairy',
    ur: 'آپ کے قریب تصدیق شدہ ڈیری دکانیں، ApnaDairy پر',
  },
  milkShop: { en: 'Milk shop', ur: 'دودھ کی دکان' },
  partnerShop: { en: 'Partner shop', ur: 'شراکت دار دکان' },
  viewShop: { en: 'View shop ›', ur: 'دکان دیکھیں ›' },
};

const CARD_WIDTH = 272;
const CARD_GAP = 12;
const SPEED_PX_PER_MS = 0.045; // gentle marquee, readable while moving

interface Props {
  shops: PartnerShop[];
  onPress: (manager: ManagerOut) => void;
}

type Palette = ReturnType<typeof useTheme>['colors'];
const makeStyles = (c: Palette) =>
  StyleSheet.create({
    wrap: { marginTop: 16 },
    header: { paddingHorizontal: 20, marginBottom: 10 },
    title: { fontSize: 18, color: c.text, fontFamily: 'BricolageGrotesque_700Bold' },
    subtitle: {
      fontSize: 12,
      color: c.textMuted,
      fontFamily: 'BricolageGrotesque_400Regular',
      marginTop: 2,
    },
    viewport: { overflow: 'hidden' },
    track: { flexDirection: 'row', paddingHorizontal: 20, gap: CARD_GAP },
    card: {
      width: CARD_WIDTH,
      borderRadius: 20,
      padding: 16,
      flexDirection: 'row',
      gap: 12,
      borderWidth: 1,
      shadowColor: '#000',
      shadowOpacity: 0.12,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    // Ad-card colour rotation, forest/amber family only.
    cardForest: { backgroundColor: c.primary, borderColor: c.primaryDeep },
    cardAmber: { backgroundColor: c.accent, borderColor: c.crimsonDeep },
    cardCream: { backgroundColor: c.card, borderColor: c.sectionBorder },
    logoDisc: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.white,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    body: { flex: 1, minWidth: 0 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    name: { flexShrink: 1, fontSize: 16, fontFamily: 'BricolageGrotesque_700Bold' },
    meta: { fontSize: 12, fontFamily: 'BricolageGrotesque_400Regular', marginTop: 2 },
    pill: {
      alignSelf: 'flex-start',
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 3,
      marginTop: 8,
    },
    pillText: { fontSize: 11, fontFamily: 'BricolageGrotesque_700Bold' },
    view: { fontSize: 12, fontFamily: 'BricolageGrotesque_700Bold', marginTop: 8 },
  });

/** Auto-scrolling partner-shop banner carousel (left-to-right marquee).
 *  Pauses while a card is pressed; tapping opens that shop. */
export function PartnerShopBanner({ shops, onPress }: Props) {
  const { colors: c } = useTheme();
  const { t, lang } = useLanguage();
  const s = makeStyles(c);
  const list = Array.isArray(shops) ? shops.filter((x) => x?.manager?.id) : [];

  // Repeat a short shop list so one marquee set is always wider than the
  // screen, then render the set twice for a seamless wrap.
  const set: PartnerShop[] = [];
  if (list.length) {
    while (set.length < 4) set.push(...list);
  }
  const setWidth = set.length * (CARD_WIDTH + CARD_GAP);

  const translateX = useRef(new Animated.Value(-setWidth)).current;
  const offsetRef = useRef(-setWidth);
  const pausedRef = useRef(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    offsetRef.current = -setWidth;
    translateX.setValue(-setWidth);
    if (!setWidth) return;
    let raf = 0;
    let last = Date.now();
    const step = () => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      if (!pausedRef.current) {
        // Left-to-right: the track moves rightwards, wrapping by one set.
        offsetRef.current += dt * SPEED_PX_PER_MS;
        if (offsetRef.current >= 0) offsetRef.current -= setWidth;
        translateX.setValue(offsetRef.current);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [setWidth, translateX]);

  if (!list.length) return null;

  const cardStyle = [s.cardForest, s.cardAmber, s.cardCream];
  // Text/pill colours per card variant, contrast-checked pairings:
  // white on forest, primaryDeep on amber, forest/ink on cream.
  const ink = [
    { name: c.white, meta: c.chatTint, pillBg: c.accent, pillText: c.primaryDeep, view: c.accent },
    { name: c.primaryDeep, meta: c.primaryDeep, pillBg: c.primary, pillText: c.white, view: c.primaryDeep },
    { name: c.text, meta: c.textMuted, pillBg: c.successTint, pillText: c.greenText, view: c.greenText },
  ];

  const renderCard = (shop: PartnerShop, key: string, index: number) => {
    const m = shop.manager;
    const variant = index % cardStyle.length;
    const colors = ink[variant];
    const name = m.center_name?.trim() ? m.center_name : t(STR.milkShop);
    const meta = [m.shop_type, m.city].filter(Boolean).join(' • ');
    const discount = Math.floor(shop.maxDiscountPct);
    const pill =
      discount > 0
        ? lang === 'ur'
          ? `${discount}% تک رعایت`
          : `Up to ${discount}% off`
        : shop.productCount > 0
          ? lang === 'ur'
            ? `${shop.productCount} مصنوعات`
            : `${shop.productCount} ${shop.productCount === 1 ? 'product' : 'products'}`
          : t(STR.partnerShop);
    return (
      <Pressable
        key={key}
        onPress={() => onPress(m)}
        onPressIn={() => {
          pausedRef.current = true;
          setTick((n) => n + 1);
        }}
        onPressOut={() => {
          pausedRef.current = false;
        }}
        style={({ pressed }) => [s.card, cardStyle[variant], pressed && { opacity: 0.85 }]}
      >
        <View style={s.logoDisc}>
          <Logo size={56} />
        </View>
        <View style={s.body}>
          <View style={s.nameRow}>
            <Text style={[s.name, { color: colors.name }]} numberOfLines={1}>
              {name}
            </Text>
            <ShopBadge isVerified={m.is_verified} hasIot={m.has_iot_device} />
          </View>
          {meta ? (
            <Text style={[s.meta, { color: colors.meta }]} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
          <View style={[s.pill, { backgroundColor: colors.pillBg }]}>
            <Text style={[s.pillText, { color: colors.pillText }]}>{pill}</Text>
          </View>
          <Text style={[s.view, { color: colors.view }]}>{t(STR.viewShop)}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={s.wrap}>
      <View style={s.header}>
        <Text style={s.title}>{t(STR.title)}</Text>
        <Text style={s.subtitle}>{t(STR.subtitle)}</Text>
      </View>
      <View style={s.viewport}>
        <Animated.View style={[s.track, { transform: [{ translateX }] }]}>
          {set.map((shop, i) => renderCard(shop, `a-${shop.manager.id}-${i}`, i))}
          {set.map((shop, i) => renderCard(shop, `b-${shop.manager.id}-${i}`, i))}
        </Animated.View>
      </View>
    </View>
  );
}
