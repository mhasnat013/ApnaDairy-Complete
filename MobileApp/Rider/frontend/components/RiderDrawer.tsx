// RiderDrawer — inDrive-style side menu (2026-12-14, Hasnat reference
// screenshots), ApnaDairy forest/amber theme. Photo, name, star rating
// (real profile rating only — honest "No rating yet" until customers can
// rate), menu with notifications badge (real count), amber mode switch.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';
import {
  getRiderMe,
  listRiderNotifications,
  type RiderProfile,
} from '@rider/services/riderService';

const STR = {
  rider: { en: 'ApnaDairy Rider', ur: 'اپنا ڈیری رائیڈر' },
  noRating: { en: 'No rating yet', ur: 'ابھی کوئی درجہ بندی نہیں' },
  verified: { en: 'Verified rider', ur: 'تصدیق شدہ رائیڈر' },
  pending: { en: 'Verification pending', ur: 'تصدیق زیر التوا ہے' },
  deliveries: { en: 'Deliveries', ur: 'ڈیلیوریاں' },
  currentRide: { en: 'Current ride', ur: 'موجودہ رائیڈ' },
  wallet: { en: 'Wallet & earnings', ur: 'والٹ اور کمائی' },
  performance: { en: 'Performance', ur: 'کارکردگی' },
  notifications: { en: 'Notifications', ur: 'اطلاعات' },
  safety: { en: 'Safety', ur: 'حفاظت' },
  settings: { en: 'Settings', ur: 'ترتیبات' },
  support: { en: 'Support', ur: 'مدد' },
  documents: { en: 'My documents', ur: 'میرے دستاویزات' },
  customerMode: { en: 'Customer mode', ur: 'کسٹمر موڈ' },
  close: { en: 'Close menu', ur: 'مینیو بند کریں' },
};

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function RiderDrawer({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors: c } = useTheme();
  const { t, isRTL } = useLanguage();
  const [profile, setProfile] = useState<RiderProfile | null>(null);
  const [notifCount, setNotifCount] = useState(0);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    getRiderMe()
      .then((me) => { if (alive) setProfile(me.rider_profile); })
      .catch(() => { /* header falls back to generic rider label */ });
    listRiderNotifications()
      .then((items) => { if (alive) setNotifCount(items.length); })
      .catch(() => { if (alive) setNotifCount(0); });
    return () => { alive = false; };
  }, [visible]);

  const go = (path: string) => {
    onClose();
    router.push(path as never);
  };

  // Real rating only if the backend ever returns one; never invented.
  const rawRating = (profile as { rating?: unknown } | null)?.rating;
  const rating = typeof rawRating === 'number' && rawRating > 0 ? Math.min(5, rawRating) : null;
  const rawCount = (profile as { rating_count?: unknown } | null)?.rating_count;
  const ratingCount = typeof rawCount === 'number' ? rawCount : null;
  const name = profile?.full_name?.trim() ? profile.full_name : t(STR.rider);
  const photo = pickPhoto(
    (profile as { photo_url?: string } | null)?.photo_url,
    (profile as { avatar_url?: string } | null)?.avatar_url,
  );

  const item = (icon: IconName, label: string, path: string, badge = 0) => (
    <Pressable
      key={label}
      onPress={() => go(path)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 16,
        paddingHorizontal: 20, paddingVertical: 16,
        backgroundColor: pressed ? c.surfaceAlt : 'transparent',
      })}
    >
      <Ionicons name={icon} size={26} color={c.primary} />
      <Text style={{ flex: 1, fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 17, color: c.text, textAlign: isRTL ? 'right' : 'left' }}>
        {label}
      </Text>
      {badge > 0 ? (
        <View style={{ minWidth: 28, height: 28, borderRadius: 14, backgroundColor: c.fillRed, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 14, color: c.white }}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: isRTL ? 'row-reverse' : 'row' }}>
        <View
          style={{
            width: '82%', maxWidth: 340, backgroundColor: c.surface,
            shadowColor: c.primaryDeep, shadowOpacity: 0.3, shadowRadius: 16, elevation: 12,
          }}
        >
          {/* Header: photo, name, stars — forest gloss band */}
          <View style={{ backgroundColor: c.primary, overflow: 'hidden', paddingHorizontal: 20, paddingTop: 52, paddingBottom: 18, borderBottomWidth: 3, borderBottomColor: c.accent }}>
            <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '22%', backgroundColor: c.gloss }} />
            <Pressable
              onPress={() => go('/(rider)/profile')}
              accessibilityRole="button"
              style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 14 }}
            >
              <View style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', borderWidth: 2, borderColor: c.accent, backgroundColor: c.white }}>
                <PictureImage uri={photo} kind="rider" seed={name} label={name} style={{ width: 64, height: 64 }} />
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.white, textAlign: isRTL ? 'right' : 'left' }}>
                  {name}
                </Text>
                <View style={{ flexDirection: isRTL ? 'row-reverse' : 'row', alignItems: 'center', gap: 2, marginTop: 4 }}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Ionicons
                      key={s}
                      name={rating != null && s <= Math.round(rating) ? 'star' : 'star-outline'}
                      size={18}
                      color={c.accent}
                    />
                  ))}
                  <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 14, color: c.chatTint, marginStart: 6 }}>
                    {rating != null
                      ? `${rating.toFixed(2)}${ratingCount != null ? ` (${ratingCount})` : ''}`
                      : t(STR.noRating)}
                  </Text>
                </View>
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.chatTint, marginTop: 3, textAlign: isRTL ? 'right' : 'left' }}>
                  {profile?.verification_status === 'approved' ? t(STR.verified) : t(STR.pending)}
                  {profile?.city ? ` · ${profile.city}` : ''}
                </Text>
              </View>
              <Ionicons name={isRTL ? 'chevron-back' : 'chevron-forward'} size={22} color={c.white} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingVertical: 8, paddingBottom: 24 }}>
            {item('bicycle-outline', t(STR.deliveries), '/(rider)/home')}
            {item('navigate-outline', t(STR.currentRide), '/(rider)/current')}
            {item('wallet-outline', t(STR.wallet), '/(rider)/performance')}
            {item('stats-chart-outline', t(STR.performance), '/(rider)/performance')}
            {item('notifications-outline', t(STR.notifications), '/(rider)/notifications', notifCount)}
            {item('shield-checkmark-outline', t(STR.safety), '/(rider)/safety')}
            {item('document-text-outline', t(STR.documents), '/(rider)/profile/documents')}
            {item('settings-outline', t(STR.settings), '/(rider)/profile')}
            {item('chatbubbles-outline', t(STR.support), '/(rider)/support')}

            <View style={{ height: 1, backgroundColor: c.border, marginHorizontal: 20, marginVertical: 14 }} />
            {/* Mode switch — amber, dark ink (theme contract) */}
            <Pressable
              onPress={() => go('/(tabs)/home')}
              accessibilityRole="button"
              accessibilityLabel={t(STR.customerMode)}
              style={({ pressed }) => ({
                marginHorizontal: 20, height: 56, borderRadius: 16, overflow: 'hidden',
                backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center',
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '40%', backgroundColor: c.gloss, borderTopLeftRadius: 16, borderTopRightRadius: 16 }} />
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 17, color: c.primaryDeep }}>
                {t(STR.customerMode)}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t(STR.close)}
          style={{ flex: 1, backgroundColor: 'rgba(10,25,18,0.55)' }}
        />
      </View>
    </Modal>
  );
}
