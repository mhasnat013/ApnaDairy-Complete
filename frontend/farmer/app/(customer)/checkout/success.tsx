// Order confirmation after a successful checkout.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../../src/components/common/Screen';
import { Card } from '../../../src/components/common/Card';
import { AppButton } from '../../../src/components/common/AppButton';
import { colors } from '../../../src/theme/colors';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { enterFade } from '../../../src/components/common/AnimatedPressable';

export default function CheckoutSuccessScreen() {
  const params = useLocalSearchParams<{ orderId?: string; count?: string; total?: string }>();
  const orderId = typeof params.orderId === 'string' ? params.orderId : '';
  // Params are only trusted when actually present and numeric: the old
  // defaults ('1' / '0') fabricated "1 order placed for Rs 0.00" when this
  // screen was opened without checkout params.
  const countRaw = typeof params.count === 'string' ? Number(params.count) : NaN;
  const totalRaw = typeof params.total === 'string' ? Number(params.total) : NaN;
  const hasSummary = Number.isFinite(countRaw) && countRaw > 0 && Number.isFinite(totalRaw);

  return (
    <Screen title="Order placed">
      <View style={styles.wrap}>
        <Card style={styles.card}>
          <Animated.View entering={ZoomIn.duration(300)} style={styles.badge}>
            <Animated.View entering={enterFade.delay(100)}>
              <Ionicons name="checkmark" size={36} color={colors.success} />
            </Animated.View>
          </Animated.View>
          <Text style={styles.heading}>Thank you! Order received.</Text>
          <Text style={styles.body}>
            {hasSummary
              ? `${countRaw} order${countRaw === 1 ? '' : 's'} placed for Rs ${totalRaw.toFixed(2)}. The area manager will confirm shortly.`
              : 'Your order has been received. The area manager will confirm shortly.'}
          </Text>
          {orderId ? (
            <View style={styles.idBox}>
              <Text style={styles.idLabel}>Order ID</Text>
              <Text style={styles.idValue} selectable>{orderId}</Text>
            </View>
          ) : null}
        </Card>
        <View style={styles.cta}>
          <AppButton
            label={orderId ? 'Track Order' : 'View Orders'}
            onPress={() =>
              orderId
                ? router.replace({
                    pathname: '/(customer)/orders/track' as never,
                    params: { orderId },
                  })
                : router.replace('/(customer)/orders' as never)
            }
          />
          <View style={styles.gap} />
          <AppButton
            label="Continue Shopping"
            variant="outline"
            onPress={() => router.replace('/(customer)/marketplace' as never)}
          />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'center' },
  card: { alignItems: 'center', paddingVertical: 28 },
  badge: { width: 88, height: 88, borderRadius: 44, backgroundColor: colors.successTint, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  heading: {
    fontSize: 22, color: colors.forest,
    fontFamily: 'BricolageGrotesque_700Bold', marginBottom: 10, textAlign: 'center' },
  body: { fontSize: 15, color: colors.ink, textAlign: 'center', lineHeight: 22 },
  idBox: {
    marginTop: 16, backgroundColor: colors.cream, borderRadius: 12,
    padding: 12, width: '100%',
  },
  idLabel: { fontSize: 12, color: colors.sage, marginBottom: 4 },
  idValue: { fontSize: 13, color: colors.ink, fontWeight: '600' },
  cta: { marginTop: 24 },
  gap: { height: 12 },
});
