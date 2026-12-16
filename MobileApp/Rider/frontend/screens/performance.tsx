// Rider Performance — inDrive-style (2026-12-14, Hasnat reference
// screenshots), ApnaDairy forest/amber theme. EVERY number is real:
// orders/cancel rate from backend counts, income/wallet from real
// delivery_fee sums, tier from real delivered count. Rating shows
// honestly as "No rating yet" until customers can rate riders.
// Daily goal is the rider's own saved target (device storage).
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { EmptyState } from '@shared/components/common/EmptyState';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import { RideCard } from '@rider/components/RideCard';
import {
  getRiderMe,
  getRiderPerformance,
  listRides,
  type RiderPerformance,
  type RiderProfile,
  type RiderRide,
} from '@rider/services/riderService';
import { clearSession } from '@shared/api/client';
import { RiderScreen, SectionTitle, Gloss } from '@rider/components/RiderChrome';

const GOAL_KEY = 'apnadairy.rider.daily_goal';

const STR = {
  title: { en: 'Performance', ur: 'کارکردگی' },
  subtitle: { en: 'Your deliveries, from real orders only', ur: 'آپ کی ڈیلیوریاں، صرف اصلی آرڈرز سے' },
  tierThisWeek: { en: 'Your tier', ur: 'آپ کا درجہ' },
  toNext: { en: 'deliveries to', ur: 'ڈیلیوریاں باقی برائے' },
  topTier: { en: 'Highest tier reached', ur: 'سب سے اونچا درجہ حاصل' },
  cancelWarn: { en: 'Your cancel rate is high. More cancellations can lower your tier.', ur: 'آپ کی منسوخی کی شرح زیادہ ہے۔ مزید منسوخیاں درجہ کم کر سکتی ہیں۔' },
  orders: { en: 'Orders', ur: 'آرڈرز' },
  rating: { en: 'Rating', ur: 'درجہ بندی' },
  noRating: { en: 'No rating yet', ur: 'ابھی کوئی درجہ بندی نہیں' },
  cancelRate: { en: 'Cancel rate', ur: 'منسوخی کی شرح' },
  seeBenefits: { en: 'See tier levels', ur: 'درجے دیکھیں' },
  hideBenefits: { en: 'Hide tier levels', ur: 'درجے چھپائیں' },
  deliveriesWord: { en: 'deliveries', ur: 'ڈیلیوریاں' },
  todaysIncome: { en: "Today's income", ur: 'آج کی کمائی' },
  incomeNote: { en: 'Delivery fees from rides delivered today.', ur: 'آج ڈیلیور شدہ رائیڈز کی ڈیلیوری فیس۔' },
  addGoal: { en: 'Add daily goal', ur: 'روزانہ کا ہدف شامل کریں' },
  editGoal: { en: 'Daily goal', ur: 'روزانہ کا ہدف' },
  goalReached: { en: 'Goal reached today. Well done!', ur: 'آج کا ہدف پورا ہو گیا۔ شاباش!' },
  goalSave: { en: 'Save goal', ur: 'ہدف محفوظ کریں' },
  goalPlaceholder: { en: 'e.g. 1000', ur: 'مثلاً 1000' },
  walletBalance: { en: 'Wallet balance', ur: 'والٹ بیلنس' },
  walletNote: { en: 'Total delivery-fee earnings. Payout is settled by your shop manager.', ur: 'کل ڈیلیوری فیس کی کمائی۔ ادائیگی آپ کے دکان مینجر سے ہوتی ہے۔' },
  bonuses: { en: 'Bonuses', ur: 'بونس' },
  noBonuses: { en: 'No bonuses yet', ur: 'ابھی کوئی بونس نہیں' },
  invite: { en: 'Invite friends', ur: 'دوستوں کو بلائیں' },
  achievements: { en: 'Achievements', ur: 'کامیابیاں' },
  firstDelivery: { en: 'First delivery', ur: 'پہلی ڈیلیوری' },
  tenDeliveries: { en: '10 deliveries', ur: '10 ڈیلیوریاں' },
  silverTier: { en: 'Silver tier', ur: 'سلور درجہ' },
  goldTier: { en: 'Gold tier', ur: 'گولڈ درجہ' },
  platinumTier: { en: 'Platinum tier', ur: 'پلاٹینم درجہ' },
  locked: { en: 'Locked', ur: 'بند' },
  unlocked: { en: 'Unlocked', ur: 'حاصل' },
  last7: { en: 'Last 7 days', ur: 'پچھلے 7 دن' },
  orderValue: { en: 'Order value delivered', ur: 'ڈیلیور شدہ آرڈر کی مالیت' },
  history: { en: 'Ride history', ur: 'رائیڈ کی تاریخ' },
  noHistory: { en: 'No rides yet', ur: 'ابھی کوئی رائیڈ نہیں ہے' },
  noHistoryBody: { en: 'Your delivered and cancelled rides will appear here.', ur: 'آپ کی ڈیلیور اور منسوخ شدہ رائیڈز یہاں نظر آئیں گی۔' },
  failedLoad: { en: 'Performance could not be loaded.', ur: 'کارکردگی لوڈ نہیں ہو سکی۔' },
  inviteMsg: { en: 'Join ApnaDairy as a rider and deliver fresh milk in your city.', ur: 'اپنا ڈیری میں رائیڈر بنیں اور اپنے شہر میں تازہ دودھ پہنچائیں۔' },
};

// Tier ladder from REAL delivered count (inDrive Basic -> Platinum).
const TIERS = [
  { name: { en: 'Basic', ur: 'بیسک' }, at: 0 },
  { name: { en: 'Silver', ur: 'سلور' }, at: 45 },
  { name: { en: 'Gold', ur: 'گولڈ' }, at: 100 },
  { name: { en: 'Platinum', ur: 'پلاٹینم' }, at: 200 },
];

function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

async function loadGoal(): Promise<number | null> {
  try {
    const raw = Platform.OS === 'web' && typeof localStorage !== 'undefined'
      ? localStorage.getItem(GOAL_KEY)
      : await SecureStore.getItemAsync(GOAL_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}

async function saveGoal(n: number): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(GOAL_KEY, String(n));
    } else {
      await SecureStore.setItemAsync(GOAL_KEY, String(n));
    }
  } catch { /* goal is a personal target; storage failure never blocks */ }
}

/** Semicircle gauge (pure Views, no SVG dependency). fraction 0..1. */
function Gauge({ fraction, color, track }: { fraction: number; color: string; track: string }) {
  const f = Math.max(0, Math.min(1, fraction));
  const size = 92;
  const ring = (borderColor: string, rotate: string) => (
    <View
      style={{
        position: 'absolute', top: 0, left: 0, width: size, height: size, borderRadius: size / 2,
        borderWidth: 10, borderColor: 'transparent',
        borderTopColor: borderColor, borderRightColor: borderColor,
        transform: [{ rotate }],
      }}
    />
  );
  return (
    <View style={{ width: size, height: size / 2 + 6, overflow: 'hidden', alignSelf: 'center' }}>
      {ring(track, '-45deg')}
      {f > 0 ? ring(color, `${-45 + f * 180}deg`) : null}
    </View>
  );
}

export default function RiderPerformanceScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const [perf, setPerf] = useState<RiderPerformance | null>(null);
  const [history, setHistory] = useState<RiderRide[]>([]);
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [goalInput, setGoalInput] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const [showTiers, setShowTiers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // allSettled, not all: one slow/failed call (ride history is the
    // heavy one) must not blank the whole screen or trap the spinner.
    // Whatever loaded renders; a simple popup shows only if the core
    // performance numbers themselves failed.
    try {
      setError(null);
      const timeout = <T,>(pr: Promise<T>) => Promise.race([pr, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))]);
      const [p, rides, me, g] = await Promise.allSettled([
        timeout(getRiderPerformance()), timeout(listRides()), timeout(getRiderMe()), timeout(loadGoal()),
      ]);
      if (p.status === 'fulfilled') setPerf(p.value);
      if (rides.status === 'fulfilled') setHistory(rides.value);
      if (me.status === 'fulfilled') setProfile(me.value?.rider_profile ?? null);
      if (g.status === 'fulfilled') setGoal(g.value);
      const failed = [p, rides, me].find(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      if (failed && isUnauthorized(failed.reason)) {
        void clearSession(); router.replace('/(auth)/login'); return;
      }
      if (p.status === 'rejected') setError(t(STR.failedLoad));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);
  // Popup must never leak over other screens: tab screens stay mounted,
  // so clear the error the moment this screen loses focus.
  useFocusEffect(useCallback(() => () => setError(null), []));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.blueText} />
      </View>
    );
  }

  const delivered = perf?.delivered_count ?? 0;
  const cancelled = perf?.cancelled_count ?? 0;
  const finished = delivered + cancelled;
  const cancelRate = finished > 0 ? Math.round((cancelled / finished) * 100) : 0;

  const tierIndex = TIERS.reduce((acc, tier, i) => (delivered >= tier.at ? i : acc), 0);
  const tier = TIERS[tierIndex];
  const nextTier = TIERS[tierIndex + 1] ?? null;
  const tierProgress = nextTier
    ? (delivered - tier.at) / (nextTier.at - tier.at)
    : 1;

  // Real delivery-fee earnings (today / 7 days / total). No fee recorded
  // on a ride = contributes nothing, never estimated.
  const deliveredWithFee = history.filter(
    (r) => r.status === 'delivered' && typeof r.delivery_fee === 'number',
  );
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const weekAgo = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
  const feeSince = (from: Date) =>
    deliveredWithFee
      .filter((r) => {
        const at = r.delivered_at ?? r.created_at;
        if (!at) return false;
        const d = new Date(at);
        return !Number.isNaN(d.getTime()) && d >= from;
      })
      .reduce((sum, r) => sum + (r.delivery_fee ?? 0), 0);
  const incomeToday = feeSince(startOfToday);
  const incomeWeek = feeSince(weekAgo);
  const wallet = deliveredWithFee.reduce((sum, r) => sum + (r.delivery_fee ?? 0), 0);

  const rawRating = (profile as { rating?: unknown } | null)?.rating;
  const rating = typeof rawRating === 'number' && rawRating > 0 ? Math.min(5, rawRating) : null;
  const photo = pickPhoto(
    (profile as { photo_url?: string } | null)?.photo_url,
    (profile as { avatar_url?: string } | null)?.avatar_url,
  );

  const gaugeCard = (
    fraction: number, color: string, value: string, sub: string | null, label: string, tint: string,
  ) => (
    <View style={{ flex: 1, backgroundColor: tint, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 6, overflow: 'hidden' }}>
      <Gloss />
      <Gauge fraction={fraction} color={color} track={c.border} />
      <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.text, textAlign: 'center', marginTop: -26 }}>
        {value}
      </Text>
      {sub ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted, textAlign: 'center' }}>{sub}</Text>
      ) : null}
      <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 13, color: c.text, textAlign: 'center', marginTop: 6 }}>
        {label}
      </Text>
    </View>
  );

  const listRow = (
    icon: React.ComponentProps<typeof Ionicons>['name'],
    title: string, sub: string, right: string | null, onPress?: () => void,
  ) => (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
      style={({ pressed }) => ({
        flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 14,
        backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1,
        borderRadius: 20, padding: 16, marginTop: 12, opacity: pressed ? 0.85 : 1,
      })}
    >
      <Ionicons name={icon} size={26} color={c.primary} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>{title}</Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2, textAlign: isRTL ? 'right' : 'left' }}>{sub}</Text>
      </View>
      {right ? (
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.greenText }}>{right}</Text>
      ) : onPress ? (
        <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={20} color={c.textMuted} />
      ) : null}
    </Pressable>
  );

  const achievements = [
    { label: t(STR.firstDelivery), done: delivered >= 1 },
    { label: t(STR.tenDeliveries), done: delivered >= 10 },
    { label: t(STR.silverTier), done: delivered >= 45 },
    { label: t(STR.goldTier), done: delivered >= 100 },
    { label: t(STR.platinumTier), done: delivered >= 200 },
  ];

  return (
    <RiderScreen title={t(STR.title)} subtitle={t(STR.subtitle)}>
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentContainerStyle={{ paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.blueText} />}
      >
        <ErrorPopup message={error} visible={!!error} onClose={() => setError(null)} />

        {/* Tier header — photo, rating badge, tier, progress (real count) */}
        <View style={{ backgroundColor: c.primary, borderRadius: 20, padding: 16, marginTop: 16, overflow: 'hidden', borderBottomWidth: 3, borderBottomColor: c.accent }}>
          <Gloss />
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 14 }}>
            <View>
              <View style={{ width: 62, height: 62, borderRadius: 31, overflow: 'hidden', borderWidth: 2, borderColor: c.accent, backgroundColor: c.white }}>
                <PictureImage uri={photo} kind="rider" seed={(profile as any)?.id ?? profile?.full_name} label={profile?.full_name ?? 'Rider'} style={{ width: 62, height: 62 }} />
              </View>
              <View style={{ position: 'absolute', bottom: -6, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: c.primaryDeep, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                <Ionicons name="star" size={12} color={c.accent} />
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 12, color: c.white }}>
                  {rating != null ? rating.toFixed(2) : '—'}
                </Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 26, color: c.white }}>{t(tier.name)}</Text>
                <Ionicons name="diamond" size={20} color={c.accent} />
              </View>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.chatTint, textAlign: isRTL ? 'right' : 'left' }}>
                {t(STR.tierThisWeek)}
              </Text>
            </View>
          </View>
          <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: c.white, marginTop: 16, textAlign: isRTL ? 'right' : 'left' }}>
            {nextTier
              ? `${nextTier.at - delivered} ${t(STR.toNext)} ${t(nextTier.name)}`
              : t(STR.topTier)}
          </Text>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.25)', marginTop: 8, overflow: 'hidden' }}>
            <View style={{ width: `${Math.round(Math.max(0, Math.min(1, tierProgress)) * 100)}%`, height: 10, borderRadius: 5, backgroundColor: c.accent }} />
          </View>
        </View>

        {cancelRate >= 20 && finished >= 5 ? (
          <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 12, backgroundColor: c.yellowTint, borderColor: c.gYellow, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden' }}>
            <Gloss />
            <Ionicons name="warning" size={26} color={c.yellowText} />
            <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, lineHeight: 21, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
              {t(STR.cancelWarn)}
            </Text>
          </View>
        ) : null}

        {/* Gauges: Orders / Rating / Cancel rate */}
        <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', gap: 10, marginTop: 12 }}>
          {gaugeCard(
            nextTier ? delivered / nextTier.at : 1,
            c.fillGreen, String(delivered),
            nextTier ? `/ ${nextTier.at}` : null,
            t(STR.orders), c.surface,
          )}
          {gaugeCard(
            rating != null ? rating / 5 : 0,
            c.fillGreen, rating != null ? rating.toFixed(2) : '—',
            rating != null ? null : t(STR.noRating),
            t(STR.rating), c.surface,
          )}
          {gaugeCard(
            cancelRate / 100,
            cancelRate >= 20 ? c.gYellow : c.fillGreen,
            `${cancelRate}%`, null,
            t(STR.cancelRate), c.yellowTint,
          )}
        </View>

        <Pressable
          onPress={() => setShowTiers((v) => !v)}
          accessibilityRole="button"
          style={({ pressed }) => ({
            backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 16,
            paddingVertical: 14, alignItems: 'center', marginTop: 12, opacity: pressed ? 0.85 : 1,
          })}
        >
          <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: c.text }}>
            {showTiers ? t(STR.hideBenefits) : t(STR.seeBenefits)}
          </Text>
        </Pressable>
        {showTiers ? (
          <View style={{ backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12 }}>
            {TIERS.map((tierRow, i) => (
              <View key={tierRow.name.en} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                <Ionicons name="diamond" size={18} color={i <= tierIndex ? c.accent : c.border} />
                <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
                  {t(tierRow.name)}
                </Text>
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted }}>
                  {tierRow.at}+ {t(STR.deliveriesWord)}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Today's income + daily goal */}
        <View style={{ backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden' }}>
          <Gloss />
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 14, color: c.textMuted, textAlign: isRTL ? 'right' : 'left' }}>
            {t(STR.todaysIncome)}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 34, color: c.text, marginTop: 4, textAlign: isRTL ? 'right' : 'left' }}>
            PKR {incomeToday}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: isRTL ? 'right' : 'left' }}>
            {t(STR.incomeNote)} · {t(STR.last7)}: PKR {incomeWeek}
          </Text>
          {goal != null ? (
            <>
              <View style={{ height: 10, borderRadius: 5, backgroundColor: c.border, marginTop: 14, overflow: 'hidden' }}>
                <View style={{ width: `${Math.min(100, Math.round((incomeToday / goal) * 100))}%`, height: 10, borderRadius: 5, backgroundColor: c.fillGreen }} />
              </View>
              <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 14, color: incomeToday >= goal ? c.greenText : c.textMuted, marginTop: 8, textAlign: isRTL ? 'right' : 'left' }}>
                {incomeToday >= goal ? t(STR.goalReached) : `${t(STR.editGoal)}: PKR ${incomeToday} / ${goal}`}
              </Text>
            </>
          ) : null}
          <Pressable
            onPress={() => { setGoalInput(goal != null ? String(goal) : ''); setGoalOpen(true); }}
            accessibilityRole="button"
            style={({ pressed }) => ({
              backgroundColor: c.surfaceAlt, borderRadius: 14, paddingVertical: 13, alignItems: 'center', marginTop: 14, opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: c.text }}>
              + {goal != null ? t(STR.editGoal) : t(STR.addGoal)}
            </Text>
          </Pressable>
        </View>

        {listRow('wallet-outline', `PKR ${wallet}`, `${t(STR.walletBalance)} · ${t(STR.walletNote)}`, null)}
        {listRow('gift-outline', t(STR.bonuses), t(STR.noBonuses), 'PKR 0')}
        {listRow('person-add-outline', t(STR.invite), t(STR.inviteMsg), null, () => {
          void Share.share({ message: t(STR.inviteMsg) }).catch(() => {});
        })}

        <SectionTitle>{t(STR.achievements)}</SectionTitle>
        <View style={{ backgroundColor: c.surface, borderColor: c.sectionBorder, borderWidth: 1, borderRadius: 20, padding: 16 }}>
          {achievements.map((a) => (
            <View key={a.label} style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: a.done ? c.accent : c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={a.done ? 'trophy' : 'lock-closed'} size={20} color={a.done ? c.primaryDeep : c.textMuted} />
              </View>
              <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 15, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
                {a.label}
              </Text>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: a.done ? c.greenText : c.textMuted }}>
                {a.done ? t(STR.unlocked) : t(STR.locked)}
              </Text>
            </View>
          ))}
        </View>

        <View style={{ backgroundColor: c.blueTint, borderColor: c.gBlue, borderWidth: 1, borderRadius: 20, padding: 16, marginTop: 12, overflow: 'hidden' }}>
          <Gloss />
          <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, textAlign: isRTL ? 'right' : 'left' }}>
            {t(STR.orderValue)}
          </Text>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 24, color: c.blueText, marginTop: 4, textAlign: isRTL ? 'right' : 'left' }}>
            Rs {perf?.delivered_order_value ?? 0}
          </Text>
        </View>

        <SectionTitle>{t(STR.history)}</SectionTitle>
        {history.length === 0 ? (
          <EmptyState title={t(STR.noHistory)} message={t(STR.noHistoryBody)} />
        ) : (
          history.map((ride, ri) => (
            <RideCard
              key={ride.id}
              item={ride}
              index={ri}
              actionLabel="open"
              onAction={() => router.push({ pathname: '/(rider)/current', params: { rideId: ride.id } })}
            />
          ))
        )}
      </ScrollView>

      {/* Daily goal editor */}
      <Modal visible={goalOpen} transparent animationType="fade" onRequestClose={() => setGoalOpen(false)}>
        <Pressable
          onPress={() => setGoalOpen(false)}
          style={{ flex: 1, backgroundColor: 'rgba(10,25,18,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 }}
        >
          <Pressable
            onPress={() => {}}
            style={{ width: '100%', maxWidth: 360, backgroundColor: c.surface, borderRadius: 20, padding: 20, borderTopWidth: 3, borderTopColor: c.accent }}
          >
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
              {t(STR.editGoal)} (PKR)
            </Text>
            <TextInput
              value={goalInput}
              onChangeText={(v) => setGoalInput(v.replace(/[^0-9]/g, ''))}
              placeholder={t(STR.goalPlaceholder)}
              placeholderTextColor={c.textMuted}
              keyboardType="number-pad"
              style={{
                backgroundColor: c.input, borderColor: c.border, borderWidth: 1, borderRadius: 14,
                paddingHorizontal: 16, height: 54, fontSize: 17, color: c.text, marginTop: 14,
                fontFamily: 'BricolageGrotesque_400Regular', textAlign: isRTL ? 'right' : 'left',
              }}
            />
            <Pressable
              onPress={() => {
                const n = Number(goalInput);
                if (Number.isFinite(n) && n > 0) {
                  setGoal(n);
                  void saveGoal(n);
                }
                setGoalOpen(false);
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({
                backgroundColor: c.accent, borderRadius: 14, height: 52, alignItems: 'center', justifyContent: 'center', marginTop: 16, opacity: pressed ? 0.85 : 1,
              })}
            >
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.primaryDeep }}>
                {t(STR.goalSave)}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </RiderScreen>
  );
}
