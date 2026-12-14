-- ============================================================
-- ApnaDairy B2C — 12_order_payment_screenshot.sql
-- Bank-transfer screenshot on the ORDER record (redesign v4).
--
-- STAGED ONLY — run in the MOBILE Supabase project SQL editor.
-- Do NOT apply blindly with other migrations; run after the
-- backend payment flow (mirror in POST /api/v1/payments/) is live.
--
-- Why: the screenshot already lands in the private `payment-receipts`
-- bucket and its path is stored on the customer_payments row
-- (receipt_path, source of truth). The order record itself had NO
-- screenshot field, so the area-manager side could not see the proof
-- from the order. This adds one mirror column on customer_orders and
-- backfills it from the latest bank-transfer payment per order.
-- The backend mirror (payment_service.set_order_receipt_path) is
-- best-effort, so this column is a convenience read — never the
-- source of truth.
-- ============================================================

ALTER TABLE customer_orders
    ADD COLUMN IF NOT EXISTS payment_receipt_path TEXT;

COMMENT ON COLUMN customer_orders.payment_receipt_path IS
    'Storage path of the bank-transfer screenshot in the private payment-receipts bucket, e.g. {customer_id}/{payment_id}.jpg. Mirrored from customer_payments.receipt_path at payment time; NULL for COD / card orders. View via a signed URL, never a public URL.';

-- Backfill: latest non-failed bank-transfer receipt per order.
UPDATE customer_orders o
SET payment_receipt_path = p.receipt_path
FROM (
    SELECT DISTINCT ON (order_id) order_id, receipt_path
    FROM customer_payments
    WHERE method = 'bank_transfer'
      AND receipt_path IS NOT NULL
      AND status <> 'failed'
    ORDER BY order_id, created_at DESC
) p
WHERE o.id = p.order_id
  AND o.payment_receipt_path IS NULL;
