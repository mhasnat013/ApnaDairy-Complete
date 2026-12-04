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
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { getShop } from '../../../src/services/customer/marketplaceService';
import type { Product, ShopDetail } from '../../../src/types/customerModels';
import { isExpiredProduct } from '../../../src/types/customerModels';
import { colors } from '../../../src/theme/colors';
import { ErrorPopup } from '../../../src/components/common/ErrorPopup';
import { CategoryIcon } from '../../../src/components/marketplace/CategoryIcon';
import { AiMilkReading } from '../../../src/components/customer/AiMilkReading';
import { ShopBadge } from '../../../src/components/common/ShopBadge';
import { pictureForCategory } from '../../../src/components/marketplace/categoryPictures';
import { clearSession } from '../../../src/api/client';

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
      <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}>
        {error ? (
          <ErrorPopup
            visible
            message={error}
            onClose={() => setError(null)}
            onRetry={() => { setLoading(true); load(); }}
            dismissable={false}
          />
        ) : (
          <ActivityIndicator size="large" color={colors.forest} />
        )}
      </View>
    );
  }

  const manager = shop.manager;
  const name =
    typeof manager?.center_name === 'string' && manager.center_name ? manager.center_name : 'Milk shop';
  const infoLine = [manager?.city, shopTypeLabel(manager?.shop_type)].filter(Boolean).join(' • ');
  const products = shop.products ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.cream, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 1024 }}>
        <FlatList
          data={products}
          keyExtractor={(item, i) => String(item.id ?? i)}
          contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
          ListHeaderComponent={
            <View>
              <TouchableOpacity
                onPress={() => router.back()}
                accessibilityLabel="Back"
                style={{ alignSelf: 'flex-start', paddingVertical: 8, paddingRight: 12 }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest }}>‹ Back</Text>
              </TouchableOpacity>
              <View
                style={{
                  backgroundColor: colors.ivory, borderRadius: 20, padding: 16,
                  flexDirection: 'row', alignItems: 'center',
                }}
              >
                <View
                  style={{
                    width: 56, height: 56, borderRadius: 28, backgroundColor: colors.cream,
                    alignItems: 'center', justifyContent: 'center', marginRight: 12,
                  }}
                >
                  <Text style={{ fontSize: 24, color: colors.forest, fontFamily: 'BricolageGrotesque_700Bold' }}>
                    {name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ flexShrink: 1, fontFamily: 'BricolageGrotesque_700Bold', fontSize: 20, color: colors.ink }} numberOfLines={2}>
                      {name}
                    </Text>
                    <ShopBadge isVerified={manager?.is_verified} hasIot={manager?.has_iot_device} size="large" />
                  </View>
                  {infoLine ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 4 }}>
                      {infoLine}
                    </Text>
                  ) : null}
                  {manager?.address ? (
                    <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 2 }}>
                      {manager.address}
                    </Text>
                  ) : null}
                </View>
              </View>
              {manager?.has_iot_device ? (
                <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 13, color: colors.sage, marginTop: 12 }}>
                  Milk from this shop is IoT tested before sale.
                </Text>
              ) : null}
              <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 18, color: colors.ink, marginTop: 20, marginBottom: 12 }}>
                Products
              </Text>
            </View>
          }
          renderItem={({ item }: { item: Product }) => (
            <ShopProductRow item={item} onPress={() => openProduct(item.id)} />
          )}
          ListEmptyComponent={
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 15, color: colors.sage }}>
                No products from this shop yet.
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
  const price = item.final_price ?? item.price;
  const picture = item.category ? pictureForCategory(item.category) : null;
  // Expired rows stay visible with an "Expired" badge; buying happens
  // on the detail screen, where Add to cart and Order Now are disabled.
  const expired = isExpiredProduct(item);
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        flexDirection: 'row', alignItems: 'center', backgroundColor: colors.ivory,
        borderRadius: 16, padding: 12, marginBottom: 10,
      }}
    >
      <View
        style={{
          width: 64, height: 64, borderRadius: 12, backgroundColor: colors.cream,
          alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginRight: 12,
        }}
      >
        {picture ? (
          <Image source={{ uri: picture }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
        ) : (
          <CategoryIcon category={item.category} name={item.name} size={28} color={colors.forest} />
        )}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.ink }} numberOfLines={1}>
          {item.name ?? 'Product'}
        </Text>
        <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 15, color: colors.forest, marginTop: 2 }}>
          {formatRs(price)}
          {item.unit ? (
            <Text style={{ fontFamily: 'BricolageGrotesque_400Regular', fontSize: 12, color: colors.sage }}> / {item.unit}</Text>
          ) : null}
        </Text>
        {/* Sale-time AI milk test, milk only: byproducts are never
            IoT-tested and show no test line. */}
        {item.category === 'milk' ? (
          <AiMilkReading reading={item.ai_reading} variant="line" />
        ) : null}
        {expired ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.dangerTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_700Bold', fontSize: 11, color: colors.danger }}>
              Expired
            </Text>
          </View>
        ) : null}
      </View>
      <Text style={{ fontSize: 20, color: colors.sage, marginLeft: 8 }}>›</Text>
    </TouchableOpacity>
  );
}
