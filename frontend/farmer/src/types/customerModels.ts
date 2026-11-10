// ApnaDairy — shared customer (B2C) domain types.
// Mirrors backend/customer/app/schemas/*.py. Single source of truth for
// customer screens and services; services re-export from here.

export interface ManagerOut {
  id?: string | null;
  center_name?: string | null;
  city?: string | null;
  phone?: string | null;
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
  product_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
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

