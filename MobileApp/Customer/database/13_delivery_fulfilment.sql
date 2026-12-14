-- ============================================================
-- ApnaDairy B2C — 13_delivery_fulfilment.sql
-- Pickup vs delivery + delivery fee on the ORDER record
-- (redesign v4, 2026-12-04).
--
-- STAGED ONLY — run in the MOBILE Supabase project SQL editor.
-- Do NOT apply blindly with other migrations; run after the
-- customer-backend fulfilment patch (CheckoutIn + order_service +
-- OrderOut) is live, so the new columns are written and read by
-- the API in the same release.
--
-- Why: at checkout the customer now chooses Pickup (collects the
-- order themselves, fee Rs 0) or Delivery (rider brings it home).
-- Delivery fee = max(Rs 90, distance_km x Rs 15), distance measured
-- shop -> customer's home. The fee is shown before confirming and
-- stored on the order, so the customer order detail AND the area
-- manager side (which reads the same order record) both show
-- fulfilment type + distance + fee.
--
-- No backfill: orders placed before this change have no fulfilment
-- choice recorded, and no distance can be reconstructed for them
-- (shop coordinates were never stored). Their columns stay NULL
-- and the app renders "not recorded" instead of guessing.
-- ============================================================

ALTER TABLE customer_orders
    ADD COLUMN IF NOT EXISTS fulfilment_type TEXT
        CHECK (fulfilment_type IN ('pickup', 'delivery')),
    ADD COLUMN IF NOT EXISTS distance_km NUMERIC,
    ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC;

COMMENT ON COLUMN customer_orders.fulfilment_type IS
    'How the customer gets the order: pickup (customer collects it from the shop) or delivery (rider brings it home). NULL on orders placed before redesign v4.';

COMMENT ON COLUMN customer_orders.distance_km IS
    'Haversine distance in km from the shop to the customer home address, 1 decimal place. NULL for pickup orders and when either coordinate was missing at checkout (fee then uncomputable — never guessed).';

COMMENT ON COLUMN customer_orders.delivery_fee IS
    'Delivery fee in Rs: max(90, distance_km x 15); Rs 0 for pickup. NULL when the fee could not be calculated at checkout (missing shop/home coordinates) — the area manager confirms the fee in that case. Not part of total_amount unless the backend patch adds it.';
