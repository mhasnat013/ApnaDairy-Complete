// Payment service — payment history, outstanding dues, and new payments.
// Bank transfer REQUIRES a receipt screenshot (multipart upload).
// test_card only works when the backend runs in test mode (honest demo).
import { b2cGet, b2cPostForm, type UploadFile } from '@shared/api/b2cClient';
import type { Dues, Payment, PaymentMethod } from '@customer/types/customerModels';

// FIX: normalize list/dues payloads (see accountService paymentDues) so
// callers never read .length on a null unpaid list or a null history.
/** Payment history for the logged-in customer. */
export async function paymentHistory(): Promise<Payment[]> {
  const list = await b2cGet<Payment[]>('/api/v1/payments/history');
  return Array.isArray(list) ? list : [];
}

/** Outstanding dues (unpaid orders + total). */
export async function paymentDues(): Promise<Dues> {
  const d = await b2cGet<Dues>('/api/v1/payments/dues');
  if (!d || typeof d !== 'object') return { unpaid_orders: [], total_dues: 0 };
  return {
    ...d,
    unpaid_orders: Array.isArray(d.unpaid_orders) ? d.unpaid_orders : [],
    total_dues:
      typeof d.total_dues === 'number' && Number.isFinite(d.total_dues) ? d.total_dues : 0,
  };
}

/** Signed, viewable URL for an order's bank-transfer receipt screenshot.
 *  The order record only carries the private storage PATH
 *  (payment_receipt_path); the bucket stays private, so the image is
 *  fetched through GET /api/v1/payments/by-order/{order_id}, which
 *  returns a 1-hour signed receipt_url. Null when the order has no
 *  bank-transfer payment (COD) or no receipt attached. */
export async function getPaymentReceiptUrl(orderId: string): Promise<string | null> {
  const out = await b2cGet<{ receipt_url?: string | null }>(
    `/api/v1/payments/by-order/${encodeURIComponent(orderId)}`,
  );
  return typeof out?.receipt_url === 'string' && out.receipt_url.trim()
    ? out.receipt_url.trim()
    : null;
}

/** Detail of one payment. */
export async function getPayment(paymentId: string): Promise<Payment> {
  return b2cGet<Payment>(`/api/v1/payments/${encodeURIComponent(paymentId)}`);
}

/**
 * Record a payment for an order.
 * - cod: no receipt needed.
 * - bank_transfer: receipt screenshot REQUIRED.
 * - test_card: demo only, backend test mode must be on.
 */
export interface JazzCashDetails { sender_name: string; sender_number: string; sender_amount: string; sender_account: string; tracking_id: string; }
export async function createPayment(
  orderId: string,
  method: PaymentMethod,
  receipt?: UploadFile,
  details?: JazzCashDetails,
): Promise<Payment> {
  if ((method === 'jazzcash' || method === 'bank_transfer') && !receipt) {
    throw new Error('A receipt picture is required for JazzCash payment.');
  }
  return b2cPostForm<Payment>(
    '/api/v1/payments/',
    { order_id: orderId, method, ...(details ?? {}) },
    { receipt },
  );
}
