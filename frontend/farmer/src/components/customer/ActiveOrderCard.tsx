// ActiveOrderCard — shown on the customer home only while an order is
// active (pending / accepted / preparing / dispatched). Same 5-stage
// journey as the track screen (placed, accepted, preparing, dispatched,
// delivered), plus the shop, the rider line when a rider is assigned,
// and a Track button to the track screen.
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../../theme/colors';
import { AppButton } from '../common/AppButton';
import { OrderStatusChip } from './OrderStatusChip';
import { ShopBadge } from '../common/ShopBadge';
import type { Order } from '../../types/customerModels';

const STAGES = [
  { key: 'pending', label: 'Placed' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'dispatched', label: 'Out for delivery' },
  { key: 'delivered', label: 'Delivered' },
] as const;

function stageIndex(status: string): number {
  return ['pending', 'accepted', 'preparing', 'dispatched', 'delivered'].indexOf(status);
}

function formatRs(value: number | null | undefined): string {
  if (value == null) return '—';
  return `Rs ${Number(value).toLocaleString('en-PK')}`;
}

interface Props {
  order: Order;
  riderName: string | null;
  onTrack: () => void;
}

/** Active-order tracker card for the home screen. */
export function ActiveOrderCard({ order, riderName, onTrack }: Props) {
  const current = stageIndex(order.status);
  const title = order.order_number != null ? `Order #${order.order_number}` : 'Order';
  const itemCount = Array.isArray(order.items) ? order.items.length : 0;
  const detailLine = [
    formatRs(order.total_amount),
    itemCount > 0 ? `${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{title}</Text>
        <OrderStatusChip status={order.status} />
      </View>
      <Text style={styles.detail} numberOfLines={1}>
        {detailLine}
      </Text>
      {order.manager_name ? (
        <View style={styles.shopRow}>
          <Text style={styles.shop} numberOfLines={1}>
            From {order.manager_name}
          </Text>
          <ShopBadge isVerified={order.manager_is_verified} hasIot={order.manager_has_iot_device} />
        </View>
      ) : null}
      {current >= 0 ? (
        <View style={styles.progress}>
          <View style={styles.dotsRow}>
            {STAGES.map((stage, i) => (
              <React.Fragment key={stage.key}>
                <View
                  style={[
                    styles.dot,
                    i < current && styles.dotDone,
                    i === current && styles.dotCurrent,
                  ]}
                />
                {i < STAGES.length - 1 ? (
                  <View style={[styles.connector, i < current && styles.connectorDone]} />
                ) : null}
              </React.Fragment>
            ))}
          </View>
          <View style={styles.labelsRow}>
            {STAGES.map((stage, i) => (
              <Text
                key={stage.key}
                style={[styles.stageLabel, i <= current && styles.stageLabelActive]}
                numberOfLines={1}
              >
                {stage.label}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      {riderName ? <Text style={styles.rider}>Rider: {riderName}</Text> : null}
      <View style={styles.trackButton}>
        <AppButton label="Track order" onPress={onTrack} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.ivory,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginHorizontal: 20,
    marginTop: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 17, color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  detail: {
    fontSize: 13,
    color: colors.sage,
    fontFamily: 'BricolageGrotesque_400Regular',
    marginTop: 6,
  },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  shop: {
    flexShrink: 1,
    fontSize: 13,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_600SemiBold',
  },
  progress: { marginTop: 16 },
  dotsRow: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.line },
  dotDone: { backgroundColor: colors.forest },
  dotCurrent: { backgroundColor: colors.amber },
  connector: { flex: 1, height: 2, backgroundColor: colors.line, marginHorizontal: 2 },
  connectorDone: { backgroundColor: colors.forest },
  labelsRow: { flexDirection: 'row', marginTop: 6 },
  stageLabel: {
    flex: 1,
    fontSize: 9,
    color: colors.sage,
    fontFamily: 'BricolageGrotesque_400Regular',
    textAlign: 'center',
  },
  stageLabelActive: { color: colors.ink, fontFamily: 'BricolageGrotesque_700Bold' },
  rider: {
    fontSize: 14,
    color: colors.ink,
    fontFamily: 'BricolageGrotesque_600SemiBold',
    marginTop: 12,
  },
  trackButton: { marginTop: 12 },
});
