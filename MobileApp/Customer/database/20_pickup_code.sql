-- ============================================================
-- ApnaDairy B2C — 20_pickup_code.sql (STAGED ONLY, mobile project)
-- Separate manager->rider pickup code on the delivery row.
-- The code is ALSO stored in customer_orders.customer_checkout
-- .pickup_code at checkout, so the flow works before this runs;
-- this column is the typed mirror (like delivery_code, SQL 15).
-- Delivery code (customer) stays separate in delivery_code.
-- ============================================================

ALTER TABLE customer_deliveries
    ADD COLUMN IF NOT EXISTS pickup_code TEXT;

COMMENT ON COLUMN customer_deliveries.pickup_code IS
    'Random 4-digit code shown to the area manager (staff API); rider enters it at the shop to mark picked_up. Separate from delivery_code (customer code entered at the door).';

-- Backfill from checkout JSON where present.
UPDATE customer_deliveries d
SET pickup_code = o.customer_checkout->>'pickup_code'
FROM customer_orders o
WHERE o.id = d.order_id
  AND d.pickup_code IS NULL
  AND o.customer_checkout->>'pickup_code' IS NOT NULL;
