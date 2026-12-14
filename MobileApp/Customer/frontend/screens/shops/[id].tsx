// app/(customer)/shops/[id].tsx
// Shop storefront: one area manager's shop page. Shows the shop name
// with the verified blue tick and the IoT badge, the shop info
// (area/city, shop type, address), and the shop's products — milk
// products carry their sale-time AI test line (AiMilkReading, variant
// "line"), byproducts show none. Tapping a product opens its detail
// screen; buying happens there, never here.
// Data: GET /marketplace/shops/{manager_id} via marketplaceService.
// Route: /(customer)/shops/[id], declared hidden in
// app/(customer)/_layout.tsx like marketplace/[id].
import React, { useCallback, useEffect, useState } from 'react';
import { AppImage } from '@shared/components/common/AppImage';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTheme } from '@shared/theme/ThemeContext';
import { useLanguage } from '@shared/i18n/LanguageContext';
import { STR_COMMON } from '@shared/i18n/common';
import { getShop } from '@customer/services/marketplaceService';
import type { Product, ShopDetail } from '@customer/types/customerModels';
import { isExpiredProduct } from '@customer/types/customerModels';
import { ErrorPopup } from '@shared/components/common/ErrorPopup';
import { AiMilkReading } from '@customer/components/AiMilkReading';
import { ShopBadge } from '@shared/components/common/ShopBadge';
import { productImageFor } from '@customer/components/productImages';
import { clearSession } from '@shared/api/client';
import { AppButton } from '@shared/components/common/AppButton';
import { PictureImage, pickPhoto } from '@shared/components/common/PictureImage';

const STR = {
  milkShop: { en: 'Milk shop', ur: 'دودھ کی دکان' },
  iotNote: {
    en: 'Milk from this shop is IoT tested before sale.',
    ur: 'اس دکان کا دودھ فروخت سے پہلے IoT سے جانچا جاتا ہے۔',
  },
  products: { en: 'Products', ur: 'مصنوعات' },
  noProducts: { en: 'No products from this shop yet.', ur: 'اس دکان کی ابھی کوئی مصنوعات نہیں ہیں۔' },
  expired: { en: 'Expired', ur: 'میعاد ختم' },
  product: { en: 'Product', ur: 'مصنوعات' },
  chatManager: { en: 'Chat with manager', ur: 'مینجر سے بات کریں' },
};

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

// The raw area_managers.type value (e.g. "milk_center") as a readable
// label. Unknown or missing types show nothing, never a guessed label.
function shopTypeLabel(type: string | null | undefined): string | null {
  if (!type || !type.trim()) return null;
  const label = type.trim().replace(/_/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// 401 after the client's silent token-refresh retry means the session is
// dead: clear it and send the user back to login instead of rendering
// stale data or a retry loop.
function isUnauthorized(e: unknown): boolean {
  return e instanceof Error && /failed: 401\b/.test(e.message);
}

export default function ShopScreen(): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [shop, setShop] = useState<ShopDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await getShop(id);
      setShop(res);
    } catch (e) {
      if (isUnauthorized(e)) { void clearSession(); router.replace('/(auth)/login'); return; }
      setError(e instanceof Error ? e.message : 'The shop could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const openProduct = useCallback((productId: string | null | undefined) => {
    if (productId) router.push(`/(customer)/marketplace/${encodeURIComponent(productId)}`);
  }, []);

  if (loading || !shop) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center', justifyContent: 'center' }}>
        {error ? (
          <ErrorPopup
            visible
            message={error}
            onClose={() => setError(null)}
            onRetry={() => { setLoading(true); load(); }}
            dismissable={false}
          />
        ) : (
          <ActivityIndicator size="large" color={c.greenText} />
        )}
      </View>
    );
  }

  const manager = shop.manager;
  const name =
    typeof manager?.center_name === 'string' && manager.center_name ? manager.center_name : t(STR.milkShop);
  const infoLine = [manager?.city, shopTypeLabel(manager?.shop_type)].filter(Boolean).join(' • ');
  const products = shop.products ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: c.background, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 1024 }}>
        <FlatList
          data={products}
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={c.fillBlue} />}
          ListHeaderComponent={
            <View>
              <TouchableOpacity
                onPress={() => router.back()}
                accessibilityLabel="Back"
                style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12 }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.blueText }}>‹ {t(STR_COMMON.back)}</Text>
              </TouchableOpacity>
              <View
                style={{
                  backgroundColor: c.blueTint, borderRadius: 20, padding: 16,
                  flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: c.border,
                  // Google yellow top accent on the blue shop header card.
                  borderTopWidth: 3, borderTopColor: c.gYellow,
                  shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8,
                  shadowOffset: { width: 0, height: 2 }, elevation: 2,
                }}
              >
                {/* Theme: bottle logo on the shop header. */}
                <PictureImage
                  uri={pickPhoto(manager?.shop_photo_url, manager?.photo_url, manager?.image_url, manager?.profile_photo_url, products.find((x) => x.image_url)?.image_url)}
                  kind="shop" label={name}
                  style={{ width: 84, height: 84, borderRadius: 16, marginRight: 12 }}
                />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ flexShrink: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: c.text }} numberOfLines={2}>
                      {name}
                    </Text>
                    <ShopBadge isVerified={manager?.is_verified} hasIot={manager?.has_iot_device} size="large" />
                  </View>
                  {infoLine ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 4 }}>
                      {infoLine}
                    </Text>
                  ) : null}
                  {manager?.address ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: c.textMuted, marginTop: 2 }}>
                      {manager.address}
                    </Text>
                  ) : null}
                </View>
              </View>
              <View style={{ marginTop: 12 }}>
                <AppButton
                  label={t(STR.chatManager)}
                  onPress={() =>
                    router.push({
                      pathname: '/(customer)/manager-chat' as never,
                      params: { managerId: String(manager?.id ?? id), managerName: name },
                    })
                  }
                />
              </View>
              {manager?.has_iot_device ? (
                <View style={{ alignSelf: 'flex-start', backgroundColor: c.greenTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginTop: 12 }}>
                  <Text style={{ fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 12, color: c.greenText }}>
                    {t(STR.iotNote)}
                  </Text>
                </View>
              ) : null}
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: c.text, marginTop: 20, marginBottom: 12 }}>
                {t(STR.products)}
              </Text>
            </View>
          }
          renderItem={({ item }: { item: Product }) => (
            <ShopProductRow item={item} onPress={() => openProduct(item.id)} />
          )}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: c.textMuted }}>
                {t(STR.noProducts)}
              </Text>
            </View>
          }
        />
      </View>
      <ErrorPopup
        visible={!!error}
        message={error}
        onClose={() => setError(null)}
        onRetry={() => { setLoading(true); load(); }}
      />
    </View>
  );
}

function ShopProductRow({ item, onPress }: { item: Product; onPress: () => void }): React.JSX.Element {
  const { colors: c } = useTheme();
  const { t } = useLanguage();
  const price = item.final_price ?? item.price;
  // Expired rows stay visible with an "Expired" badge; buying happens
  // on the detail screen, where Order Now is disabled.
  const expired = isExpiredProduct(item);
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', backgroundColor: c.greenTint,
        borderRadius: 16, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: c.border, borderLeftWidth: 4, borderLeftColor: c.gGreen,
        shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 }, elevation: 1,
      }}
    >
      <View
        style={{
          width: 64, height: 64, borderRadius: 12, backgroundColor: c.yellowTint,
          alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginRight: 12,
        }}
      >
        <AppImage source={productImageFor(item)} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: c.text }} numberOfLines={1}>
          {item.name ?? t(STR.product)}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 16, color: c.greenText, marginTop: 2 }}>
          {formatRs(price)}
          {item.unit ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: c.textMuted }}> / {item.unit}</Text>
          ) : null}
        </Text>
        {/* Sale-time AI milk test, milk only: byproducts are never
            IoT-tested and show no test line. */}
        {item.category === 'milk' ? (
          <AiMilkReading reading={item.ai_reading} variant="line" />
        ) : null}
        {expired ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: c.redTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: c.redText }}>
              {t(STR.expired)}
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={{ fontSize: 20, color: c.textMuted, marginLeft: 8 }}>›</Text>
    </TouchableOpacity>
  );
}
