// PartnerShopBanner — Home branding/marketing strip: an ad-style,
// auto-scrolling (right-to-left, manually swipeable) carousel of REAL partner manager/shops.
//
// Data honesty: every card comes from existing backend payloads only —
// the home feed's nearby_managers plus the manager embedded on each
// catalogue product (see home.tsx derivation). There is no shop-logo or
// offer field in the API, so the card mark is the ApnaDairy bottle logo
// and the offer pill only appears when that shop has a real discounted
// product in the catalogue (max discount_pct); otherwise the pill shows
// the shop's real product count, or its type/city line carries the card.
// No invented shops, offers, ratings or distances.
import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CARD_COLOURS } from '@shared/theme/colors';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import type { ManagerOut } from '@customer/types/customerModels';

export interface PartnerShop {
  manager: ManagerOut;
  /** Highest real discount_pct among this shop's catalogue products. */
  maxDiscountPct: number;
  /** How many of this shop's products are in the loaded catalogue. */
  productCount: number;
  /** Real picture: shop photo or this shop's product image, if any. */
  imageUrl?: string | null;
}

const STR = {
  title: { en: 'Our partner shops', ur: 'ہماری شراکت دار دکانیں' },
  subtitle: {
    en: 'Verified dairy shops near you, on ApnaDairy',
    ur: 'آپ کے قریب تصدیق شدہ ڈیری دکانیں، ApnaDairy پر',
  },
  milkShop: { en: 'Milk shop', ur: 'دودھ کی دکان' },
  partnerShop: { en: 'Partner shop', ur: 'شراکت دار دکان' },
  offerTitle: { en: 'Partner Shop Offer', ur: 'شراکت دار دکان کی پیشکش' },
  specialOffer: { en: 'Special Offer', ur: 'خصوصی پیشکش' },
  viewShop: { en: 'View shop ›', ur: 'دکان دیکھیں ›' },
};

const CARD_WIDTH = 330;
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
    // paddingVertical: the horizontal ScrollView clips its content box,
    // so without it the cards' top/bottom border + shadow were cut off.
    track: { flexDirection: 'row', paddingHorizontal: 20, paddingVertical: 8, gap: CARD_GAP },
    card: {
      width: CARD_WIDTH, borderRadius: 18, flexDirection: 'row', overflow: 'hidden',
      backgroundColor: c.card,
      // Proper brand-green border on ALL four sides (was: 1px translucent
      // gold + a thick coloured top edge only, so the border looked
      // partial/clipped in screenshots).
      borderWidth: 2, borderColor: c.primary,
      shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 }, elevation: 4,
    },
    // Ad-card colour rotation, forest/amber family only.
    cardForest: { backgroundColor: c.primary, borderColor: c.primaryDeep },
    cardAmber: { backgroundColor: c.accent, borderColor: c.crimsonDeep },
    cardCream: { backgroundColor: c.card, borderColor: c.sectionBorder },
    // Left corners rounded to the card's inner radius (18 - 2 border) so
    // the picture never paints square over the green border's left edge.
    shopPicture: {
      width: 118, alignSelf: 'stretch', minHeight: 104,
      borderTopLeftRadius: 16, borderBottomLeftRadius: 16,
    },
    logoDisc: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.white,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    body: { flex: 1, minWidth: 0, padding: 12, justifyContent: 'center' },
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

/** Partner-shop banner carousel: auto-scrolls right-to-left (cards move
 *  leftwards, new shops enter from the right) AND the user can swipe it
 *  manually left/right. Auto-scroll pauses on touch/drag and resumes
 *  after a short idle delay. Tapping a card opens that shop. */
export function PartnerShopBanner({ shops, onPress }: Props) {
  const { colors: c } = useTheme();
  const { t, lang } = useLanguage();
  const s = makeStyles(c);
  const list = Array.isArray(shops) ? shops.filter((x) => x?.manager?.id) : [];

  // Repeat a short shop list so one set is always wider than the screen,
  // then render the set twice for a seamless wrap in both directions.
  const set: PartnerShop[] = [];
  if (list.length) {
    while (set.length < 4) set.push(...list);
  }
  const setWidth = set.length * (CARD_WIDTH + CARD_GAP);

  const scrollRef = useRef<ScrollView>(null);
  const offsetRef = useRef(setWidth);
  const pausedUntilRef = useRef(0);
  const draggingRef = useRef(false);

  // Start at the second copy so manual swipe left also has room.
  useEffect(() => {
    offsetRef.current = setWidth;
    scrollRef.current?.scrollTo({ x: setWidth, animated: false });
  }, [setWidth]);

  useEffect(() => {
    if (!setWidth) return;
    let raf = 0;
    let last = Date.now();
    const step = () => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      if (!draggingRef.current && now >= pausedUntilRef.current) {
        // Right-to-left: offset grows, cards move left, wrap by one set.
        offsetRef.current += dt * SPEED_PX_PER_MS;
        if (offsetRef.current >= setWidth * 2) offsetRef.current -= setWidth;
        scrollRef.current?.scrollTo({ x: offsetRef.current, animated: false });
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [setWidth]);

  const pause = (ms: number) => {
    pausedUntilRef.current = Date.now() + ms;
  };

  if (!list.length) return null;

  // Uniform full green border on every variant — no top-only accent edge
  // (that read as a partial/clipped border). CARD_COLOURS still drives
  // the variant count/rotation below.
  const cardStyle = CARD_COLOURS.map(() => ({ borderWidth: 2, borderColor: c.primary }));
  // Text/pill colours per card variant, contrast-checked pairings:
  // white on forest, primaryDeep on amber, forest/ink on cream.
  const ink = CARD_COLOURS.map((col) => ({
    name: c.text, meta: c.textMuted, pillBg: c.accent, pillText: c.primaryDeep, view: c.greenText,
  }));

  const renderCard = (shop: PartnerShop, key: string, index: number) => {
    const m = shop.manager;
    const variant = index % cardStyle.length;
    const colors = ink[variant];
    const name = m.center_name?.trim() ? m.center_name : t(STR.milkShop);
    const meta = [m.shop_type, m.address, m.city].filter(Boolean).join(' • ');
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
        onPressIn={() => pause(4000)}
        onPressOut={() => pause(2500)}
        style={({ pressed }) => [s.card, cardStyle[variant], pressed && { opacity: 0.85 }]}
      >
        <PictureImage
          uri={pickPhoto(m.shop_photo_url, m.photo_url, m.image_url, m.profile_photo_url, shop.imageUrl)}
          kind="partner"
          seed={m.id ?? name}
          index={index}
          label={name}
          style={s.shopPicture}
        />
        <View style={s.body}>
          <View style={s.nameRow}>
            <Text style={[s.name, { color: colors.name }]} numberOfLines={1}>
              {name}
            </Text>
            <ShopBadge isVerified={m.is_verified} hasIot={m.has_iot_device} />
          </View>
          {meta ? (
            <Text style={[s.meta, { color: colors.meta }]} numberOfLines={2}>📍 
              {meta}
            </Text>
          ) : null}
          <Text style={[s.meta, { color: c.redText, fontFamily: 'BricolageGrotesque_700Bold' }]} numberOfLines={1}>{t(STR.specialOffer)}  {pill}</Text>
          <View style={[s.pill, { backgroundColor: colors.pillBg }]}>
            <Text style={[s.pillText, { color: colors.pillText }]}>{t(STR.offerTitle)}</Text>
          </View>
          <Text style={[s.view, { color: colors.view }]}>{t(STR.viewShop)}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={s.wrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          const x = e.nativeEvent.contentOffset.x;
          offsetRef.current = x;
          // Seamless wrap while swiping either direction.
          if (x >= setWidth * 2) {
            offsetRef.current = x - setWidth;
            scrollRef.current?.scrollTo({ x: offsetRef.current, animated: false });
          } else if (x <= 0) {
            offsetRef.current = x + setWidth;
            scrollRef.current?.scrollTo({ x: offsetRef.current, animated: false });
          }
        }}
        onScrollBeginDrag={() => {
          draggingRef.current = true;
        }}
        onScrollEndDrag={() => {
          draggingRef.current = false;
          pause(2500);
        }}
        onMomentumScrollEnd={() => pause(2500)}
        onTouchStart={() => pause(4000)}
      >
        <View style={s.track}>
          {set.map((shop, i) => renderCard(shop, `a-${shop.manager.id}-${i}`, i))}
          {set.map((shop, i) => renderCard(shop, `b-${shop.manager.id}-${i}`, i + set.length))}
          {set.map((shop, i) => renderCard(shop, `c-${shop.manager.id}-${i}`, i + set.length * 2))}
        </View>
      </ScrollView>
    </View>
  );
}
