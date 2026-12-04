// Customer order service — typed wrappers over the B2C API.
// Shapes mirror backend schemas/orders.py. customer_id is derived
// server-side from the JWT; the client never sends it.
import { b2cGet, b2cPost, qs } from '../../api/b2cClient';
import type {
  Address,
  Cart,
  CheckoutResult,
  Order,
  OrderItem,
  OrderList,
  OrderStatus,
  PaymentMethod,
  ReorderResult,
  TimelineEvent,
} from '../../types/customerModels';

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
  messages: Array<{ from: string; text: string; created_at: string }>;
  events: TimelineEvent[];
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
  return {
    ...d,
    live: {
      latitude: typeof live?.latitude === 'number' ? live.latitude : null,
      longitude: typeof live?.longitude === 'number' ? live.longitude : null,
    },
    live_updated_at: typeof d.live_updated_at === 'string' ? d.live_updated_at : null,
    messages: Array.isArray(d.messages) ? d.messages : [],
    events: Array.isArray(d.events) ? d.events : [],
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

/** @deprecated Use listAddresses() from addressService. */
export async function fetchAddresses(): Promise<Address[]> {
  const { listAddresses } = await import('./addressService');
  return listAddresses();
}

/** Cart summary shape used by the checkout screen. */
export interface CartSummary {
  items: Array<{ product_name: string; quantity: number; line_total: number }>;
  total_items: number;
  total_amount: number;
}

/** @deprecated Use getCart() from cartService. */
export async function fetchCartSummary(): Promise<CartSummary> {
  const { getCart } = await import('./cartService');
  const cart: Cart = await getCart();
  return {
    items: (cart.items ?? []).map((i) => ({
      product_name: i.product_name,
      quantity: i.quantity,
      line_total: i.line_total,
    })),
    total_items: cart.total_items,
    total_amount: cart.total_amount,
  };
}

export type { PaymentMethod };

/** @deprecated Use checkout() from checkoutService. */
export async function placeOrder(
  addressId: string,
  paymentMethod: PaymentMethod,
  note?: string,
): Promise<CheckoutResult> {
  const { checkout } = await import('./checkoutService');
  return checkout({ address_id: addressId, payment_method: paymentMethod, note });
}

/** @deprecated Use listOrders() — this returns the orders array directly. */
export async function fetchOrders(status?: OrderStatus): Promise<Order[]> {
  const res = await listOrders(status);
  return res.orders;
}

/** @deprecated Use getOrder(). */
export const fetchOrderDetail = getOrder;

/** @deprecated Use trackOrder(). */
export const fetchDelivery = trackOrder;
