-- 18_product_image_url.sql
-- Run in the WEB Supabase project (aquatwwnpvnmirkqnhlp) — products
-- lives there, NOT in the mobile project. Numbering follows the
-- MobileApp sequence (Customer/database + Rider/database, last 17).
-- Status: STAGED 2026-12-14, not applied by the agent.
--
-- Why: rider item_image_url and marketplace image_url read the real
-- product image from products; no image column is selected anywhere
-- in the backend today and the live marketplace payload carries no
-- image field. Backend code is fail-open until this runs (image_url
-- stays null, app shows bundled artwork), then real URLs flow.
-- Populate image_url per product (public URL) after applying;
-- a null value keeps the bundled-artwork fallback.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS image_url text;

COMMENT ON COLUMN public.products.image_url IS
  'Public product image URL shown in mobile marketplace + rider ride cards. NULL = bundled artwork fallback.';
