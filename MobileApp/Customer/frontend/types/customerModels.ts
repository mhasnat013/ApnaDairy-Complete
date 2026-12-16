// ApnaDairy — shared customer (B2C) domain types.
// Mirrors backend/customer/app/schemas/*.py. Single source of truth for
// customer screens and services; services re-export from here.

export interface ManagerOut {
  id?: string | null;
  center_name?: string | null;
  city?: string | null;
  phone?: string | null;
  // Shop display fields (additive, from the customer API): the shop's
  // address and raw shop type (area_managers.address / .type), whether
  // the manager is verified, and whether the manager has an IoT device.
  address?: string | null;
  shop_type?: string | null;
  is_verified?: boolean | null;
  has_iot_device?: boolean | null;
  // Shop coordinates (rider v2 backend): null until the manager saves a
  // shop location — maps/fees must treat null as unknown, never guess.
  photo_url?: string | null;
  shop_photo_url?: string | null;
  image_url?: string | null;
  profile_photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

// One shop storefront: GET /marketplace/shops/{manager_id}.
export interface ShopDetail {
  manager?: ManagerOut | null;
  products: Product[];
  total: number;
}

// Sale-time IoT test result for one milk product, from the customer
// API's ai_reading field (latest accepted milk_collections row for the
// product's area manager + milk_type). All fields are null when there
// is no accepted test yet. This is the AI result the web side shows
// at sale time; freshness_category / ai_price on Product are expiry
// math, not this test. Byproducts never carry a reading.
export interface AiReading {
  grade?: string | null; // premium | fresh | standard
  model_quality?: string | null; // Good | Acceptable | Poor | Spoiled
  freshness_score?: number | null; // 0-100
  freshness_hours?: number | null;
  spoilage_pct?: number | null;
  adulteration_risk?: string | null; // low | medium | high
  water_pct?: number | null; // chance of added water, 0-100
  ai_price_per_l?: number | null; // AI-suggested price, Rs per litre
  temperature_c?: number | null;
  ph?: number | null;
  ec_ms?: number | null;
  tds_ppm?: number | null;
  tested_at?: string | null;
  device_serial?: string | null;
}

export interface Product {
  id?: string | null;
  name?: string | null;
  category?: string | null;
  milk_type?: string | null;
  unit?: string | null;
  price?: number | null;
  discount_pct?: number | null;
  final_price?: number | null;
  stock_qty?: number | null;
  // Milk availability: listed_l from the web products table (stock_qty
  // is NULL for milk rows by constraint). available_qty is the API's
  // unified availability figure: listed_l for milk, stock_qty otherwise.
  listed_l?: number | null;
  available_qty?: number | null;
  made_on?: string | null;
  expires_on?: string | null;
  freshness_days?: number | null;
  freshness_category?: string | null;
  ai_price?: number | null;
  // Charged unit price from the backend (near-expiry dynamic price
  // when it applies, else final_price). Checkout displays this.
  charged_price?: number | null;
  // Sale-time IoT test result; milk only, null for byproducts and
  // for milk with no accepted test yet.
  ai_reading?: AiReading | null;
  is_available?: boolean | null;
  description?: string | null;
  image_url?: string | null;
  manager?: ManagerOut | null;
}

export interface ProductList {
  items: Product[];
  total: number;
  page: number;
  page_size: number;
}

export interface WishlistItem {
  id: string;
  product_id: string;
  product?: Product | null;
  created_at?: string | null;
}

export interface CartItem {
  id: string;
  product_id: string;
  // Owning shop, when the cart payload carries it (rider v2 delivery
  // quote needs a manager_id; absent = quote degrades honestly).
  manager_id?: string | null;
  area_manager_id?: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  // Expiry of the product at read time (from the cart API):
  // freshness_days is (expires_on - today).days, the same figure the
  // catalog uses. Below 0 means expired. Both are null when the
  // product has no expiry date.
  expires_on?: string | null;
  freshness_days?: number | null;
}

// Expired exactly as the backend defines it: the product's expiry date
// is before today, i.e. the API's freshness_days is below 0. A product
// expiring today (freshness_days 0) is still orderable. Prefer the
// server-computed freshness_days when present (same value the checkout
// gate uses); fall back to comparing expires_on against the device's
// local date only when freshness_days is missing. The freshness
// category alone cannot tell this apart: the backend labels both
// near-expiry and expired products "C". A product with no expiry
// information is never treated as expired.
export function isExpiredProduct(product: {
  freshness_days?: number | null;
  expires_on?: string | null;
}): boolean {
  if (typeof product.freshness_days === 'number') {
    return product.freshness_days < 0;
  }
  if (product.expires_on) {
    const exp = product.expires_on.slice(0, 10);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    return exp < today;
  }
  return false;
}

export interface Cart {
  items: CartItem[];
  total_items: number;
  total_amount: number;
}

export type PaymentMethod = 'cod' | 'bank_transfer' | 'card' | string;

export interface CheckoutResult {
  orders: Order[];
}

export type OrderStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled'
  | 'rejected'
  | string;

export interface OrderItem {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface TimelineEvent {
  type: string;
  message: string;
  created_at?: string | null;
}

export interface Order {
  id: string;
  customer_id: string;
  area_manager_id: string;
  address_id: string;
  status: OrderStatus;
  payment_method: string;
  note?: string | null;
  total_amount: number;
  currency: string;
  created_at?: string | null;
  items: OrderItem[];
  timeline: TimelineEvent[];
  // Per-customer order number (#1 = first order ever, across all shops)
  // and the shop name; present on list, detail, and checkout responses.
  order_number?: number | null;
  manager_name?: string | null;
  // Shop badges for the order card (additive, from the customer API).
  manager_is_verified?: boolean | null;
  manager_has_iot_device?: boolean | null;
  // v4: bank-transfer receipt path (mirror of customer_payments.receipt_path;
  // a storage path, NOT a viewable URL — the signed URL comes from
  // GET /payments/by-order/{id}) + fulfilment (pickup/delivery, distance,
  // fee). Additive; null on orders placed before v4.
  payment_receipt_path?: string | null;
  fulfilment_type?: string | null;
  distance_km?: number | null;
  delivery_fee?: number | null;
  delivery_timing?: string | null;
  scheduled_date?: string | null;
  scheduled_time_slot?: string | null;
  scheduled_label?: string | null;
  // ONE unified 4-digit code (pickup + delivery): customer shows it,
  // rider/manager enters it. Null on orders placed before it existed.
  delivery_code?: string | null;
}

export interface OrderList {
  orders: Order[];
  total: number;
  page: number;
  page_size: number;
}

export interface ReorderResult {
  added_items: number;
  total_amount: number;
}

export type VerificationStatus = 'pending' | 'approved' | 'rejected' | string;

export interface CustomerProfile {
  id: string;
  auth_user_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  phone?: string | null;
  role: string;
  verification_status: string;
  area_manager_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface Address {
  id: string;
  customer_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  city: string;
  photo_url?: string | null;
  shop_photo_url?: string | null;
  image_url?: string | null;
  profile_photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean | null;
}

export interface AddressInput {
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  city: string;
  photo_url?: string | null;
  shop_photo_url?: string | null;
  image_url?: string | null;
  profile_photo_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  is_default?: boolean;
}

export interface Payment {
  id: string;
  order_id: string;
  order_total?: number | null;
  customer_id: string;
  amount: number;
  method: string;
  status: string;
  receipt_path?: string | null;
  created_at?: string | null;
}

export interface Dues {
  unpaid_orders: Array<{ order_id: string; total_amount: number; status: string }>;
  total_dues: number;
}

export type ComplaintCategory = 'quality' | 'rider' | 'order' | 'payment' | string;
export type ComplaintStatus = 'open' | 'in_review' | 'resolved' | 'closed' | string;

export interface ComplaintMessage {
  sender: string;
  text: string;
  created_at?: string;
}

export interface Complaint {
  id: string;
  customer_id: string;
  order_id?: string | null;
  category: string;
  subject: string;
  description: string;
  photo_path?: string | null;
  status: string;
  messages: ComplaintMessage[];
  created_at?: string | null;
  updated_at?: string | null;
}

export interface CustomerNotification {
  id: string;
  customer_id: string;
  title: string;
  body?: string | null;
  kind: string;
  is_read: boolean;
  created_at?: string | null;
}

export interface NotificationList {
  items: CustomerNotification[];
  unread_count: number;
  page: number;
  page_size: number;
}

export interface HomeFeed {
  greeting?: string | null;
  customer_name?: string | null;
  is_verified?: boolean | null;
  featured?: Product[] | null;
  nearby_managers?: ManagerOut[] | null;
  value_picks?: Product[] | null;
  pending_dues?: number | null;
  unread_notifications?: number | null;
}

