// Customer order service — typed wrappers over the B2C API.
// Shapes mirror backend schemas/orders.py. customer_id is derived
// server-side from the JWT; the client never sends it.
import { b2cGet, b2cPost, qs } from '@shared/api/b2cClient';
import type {
  CheckoutResult,
  Order,
  OrderItem,
  OrderList,
  OrderStatus,
  PaymentMethod,
  ReorderResult,
  TimelineEvent,
} from '@customer/types/customerModels';

export type { Order, OrderItem, OrderList, OrderStatus, ReorderResult, TimelineEvent };

export interface RiderInfo {
  name: string | null;
  phone: string | null;
  rating: number | null;
  vehicle_label: string | null;
  vehicle_plate: string | null;
}

export interface Delivery {
  delivery_id: string;
  order_id: string;
  status: string | null;
  rider: RiderInfo | null;
  message: string | null;
  live: { latitude: number | null; longitude: number | null };
  // Stamp of the latest live-location update; null until the backend
  // migration adds it (the live line then shows no time).
  live_updated_at: string | null;
  // Rider v2: manager messages ride the same thread (sender_role).
  messages: Array<{ from: string; sender_role?: string | null; text: string; created_at: string }>;
  // Rider v2 map points (null until the backend returns them — the
  // track map draws only real coordinates). Aliases from alternate
  // payloads (pickup_*/delivery_*) normalize into shop_*/customer_*.
  shop_latitude?: number | null;
  shop_longitude?: number | null;
  customer_latitude?: number | null;
  customer_longitude?: number | null;
  distance_km?: number | null;
  delivery_fee?: number | null;
  rider_to_customer_distance_km?: number | null;
  rider_to_shop_distance_km?: number | null;
  delivery_timing?: string | null;
  scheduled_date?: string | null;
  scheduled_time_slot?: string | null;
  scheduled_label?: string | null;
  manager_id?: string | null;
  events: TimelineEvent[];
  // Rule 3 (2026-12-09): true once the order completes — the order chat
  // is closed and no messages are kept. Null/absent on older payloads;
  // callers also treat a delivered/cancelled delivery status as closed.
  chat_closed?: boolean | null;
  // ONE unified delivery code (random at checkout): customer shows it,
  // rider enters it to mark delivered. Same code on every surface.
  delivery_code?: string | null;
}

/** Random UUID v4 for the Idempotency-Key header (one per checkout attempt). */
export function newIdempotencyKey(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// FIX: normalize order payloads so screens never read .length/.map on null:
// a null orders list becomes [], a null items/timeline list becomes [], and
// a non-numeric total becomes 0. Field values themselves pass through.
function normalizeOrder(o: Order): Order {
  return {
    ...o,
    items: Array.isArray(o.items) ? o.items : [],
    timeline: Array.isArray(o.timeline) ? o.timeline : [],
    total_amount:
      typeof o.total_amount === 'number' && Number.isFinite(o.total_amount) ? o.total_amount : 0,
  };
}

/** Paginated orders, optionally filtered by status. */
export async function listOrders(
  status?: OrderStatus,
  page = 1,
  pageSize = 20,
): Promise<OrderList> {
  const res = await b2cGet<OrderList>('/api/v1/orders/' + qs({ status, page, page_size: pageSize }));
  if (!res || typeof res !== 'object') {
    return { orders: [], total: 0, page, page_size: pageSize };
  }
  // BILAL BUG FIX (2026-12-04): the old code read ONLY res.orders, so any
  // other envelope (bare array, {items}, {data}, {results}) silently
  // became [] — the screen then showed 0/0/0 with "No orders yet" and no
  // error, even though the rows existed. Accept those envelopes too.
  const raw = res as unknown as Record<string, unknown>;
  const list: unknown[] = Array.isArray(res)
    ? res
    : Array.isArray(raw.orders)
      ? raw.orders
      : Array.isArray(raw.items)
        ? raw.items
        : Array.isArray(raw.data)
          ? raw.data
          : Array.isArray(raw.results)
            ? raw.results
            : [];
  const orders = (list as Order[]).map(normalizeOrder);
  return {
    ...res,
    orders,
    total: typeof res.total === 'number' && Number.isFinite(res.total) ? res.total : orders.length,
    page: typeof res.page === 'number' && Number.isFinite(res.page) ? res.page : page,
    page_size:
      typeof res.page_size === 'number' && Number.isFinite(res.page_size) ? res.page_size : pageSize,
  };
}

/** Order detail with items + delivery timeline. */
export async function getOrder(orderId: string): Promise<Order> {
  const order = await b2cGet<Order>(`/api/v1/orders/${encodeURIComponent(orderId)}`);
  if (!order || typeof order !== 'object') {
    throw new Error('The order could not be loaded. Please try again.');
  }
  return normalizeOrder(order);
}

/** Cancel an order (only pending/accepted). */
export async function cancelOrder(orderId: string): Promise<Order> {
  return b2cPost<Order>(`/api/v1/orders/${encodeURIComponent(orderId)}/cancel`, {});
}

/** Copy a previous order's items back into the cart. */
export async function reorder(orderId: string): Promise<ReorderResult> {
  return b2cPost<ReorderResult>(`/api/v1/orders/${encodeURIComponent(orderId)}/reorder`, {});
}

// Delivery tracking: rider, live location, chat, timeline.
// FIX: live coords pass through untouched when present; a missing live
// object, message list, or timeline normalizes to null coords / empty lists
// instead of crashing the track screen's events.length read.
export async function trackOrder(orderId: string): Promise<Delivery> {
  const d = await b2cGet<Delivery>(`/api/v1/rider/order/${encodeURIComponent(orderId)}`);
  if (!d || typeof d !== 'object') {
    throw new Error('The delivery details could not be loaded. Please try again.');
  }
  const live = d.live && typeof d.live === 'object' ? d.live : null;
  const raw = d as unknown as Record<string, unknown>;
  const num = (...keys: string[]): number | null => {
    for (const k of keys) if (typeof raw[k] === 'number') return raw[k] as number;
    return null;
  };
  return {
    ...d,
    shop_latitude: num('shop_latitude', 'pickup_latitude', 'manager_latitude'),
    shop_longitude: num('shop_longitude', 'pickup_longitude', 'manager_longitude'),
    customer_latitude: num('customer_latitude', 'delivery_latitude', 'drop_latitude'),
    customer_longitude: num('customer_longitude', 'delivery_longitude', 'drop_longitude'),
    distance_km: num('distance_km'),
    delivery_fee: num('delivery_fee'),
    rider_to_customer_distance_km: num('rider_to_customer_distance_km'),
    rider_to_shop_distance_km: num('rider_to_shop_distance_km'),
    delivery_timing: typeof raw.delivery_timing === 'string' ? raw.delivery_timing : null,
    scheduled_date: typeof raw.scheduled_date === 'string' ? raw.scheduled_date : null,
    scheduled_time_slot: typeof raw.scheduled_time_slot === 'string' ? raw.scheduled_time_slot : null,
    scheduled_label: typeof raw.scheduled_label === 'string' ? raw.scheduled_label : null,
    manager_id:
      typeof raw.manager_id === 'string' ? raw.manager_id
      : typeof raw.area_manager_id === 'string' ? raw.area_manager_id
      : null,
    live: {
      latitude: typeof live?.latitude === 'number' ? live.latitude : null,
      longitude: typeof live?.longitude === 'number' ? live.longitude : null,
    },
    live_updated_at: typeof d.live_updated_at === 'string' ? d.live_updated_at : null,
    messages: Array.isArray(d.messages) ? d.messages : [],
    events: Array.isArray(d.events) ? d.events : [],
    chat_closed: typeof d.chat_closed === 'boolean' ? d.chat_closed : null,
    delivery_code: typeof raw.delivery_code === 'string' ? raw.delivery_code : null,
  };
}

/** Statuses the customer is allowed to cancel from (matches backend CANCELLABLE_STATUSES). */
export const CANCELLABLE = new Set<OrderStatus>(['pending', 'accepted']);

/** Short human label for an order status (no emojis). */
export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    pending: 'Pending',
    accepted: 'Accepted',
    preparing: 'Preparing',
    dispatched: 'Dispatched',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
    rejected: 'Rejected',
  };
  return map[status] ?? status;
}

/** Chip color key for an order status. Every status gets its own tone so the
filter pills and order cards are never the same color: pending is amber,
accepted is dark green on pale mint, preparing is near-black on pale beige,
dispatched ("With rider") stays blue, delivered is green, cancelled/rejected
are red. */
export function statusTone(status: string): 'warning' | 'accepted' | 'preparing' | 'info' | 'success' | 'danger' | 'muted' {
  switch (status) {
    case 'pending':
      return 'warning';
    case 'accepted':
      return 'accepted';
    case 'preparing':
      return 'preparing';
    case 'dispatched':
      return 'info';
    case 'delivered':
      return 'success';
    case 'cancelled':
    case 'rejected':
      return 'danger';
    default:
      return 'muted';
  }
}

// ---------------------------------------------------------------------------
// Backward-compatible aliases — existing customer screens import these names.
// New code should use listOrders/getOrder/trackOrder/checkout/addressService.
// ---------------------------------------------------------------------------

export type { PaymentMethod };

/** @deprecated Use checkout() from checkoutService. */
export async function placeOrder(
  addressId: string,
  paymentMethod: PaymentMethod,
  note?: string,
): Promise<CheckoutResult> {
  const { checkout } = await import('@customer/services/checkoutService');
  return checkout({ address_id: addressId, payment_method: paymentMethod, note });
}

/** @deprecated Use listOrders() — this returns the orders array directly. */
export async function fetchOrders(status?: OrderStatus): Promise<Order[]> {
  const res = await listOrders(status);
  return res.orders;
}
