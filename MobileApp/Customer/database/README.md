# Customer database — mobile Supabase project

Project: **mobile** `bxsvnamareirdgjqngba` ("ApnaDairy Mobile App").
(The web project `aquatwwnpvnmirkqnhlp` is read-mostly from this
service; farmer tables live there — see `../../Farmer/database/`.)
Run in the Supabase SQL Editor as project owner, in numeric order.
Numbering is shared with `../../Rider/database/` (09, 11, 14, 15, 17
live there); there is no `10_*.sql` in the sources.

| Order | File | Applied status (as known 2026-12-14) |
|---|---|---|
| 05 | `05_b2c_tables.sql` | ✅ applied (per source README) |
| 06 | `06_b2c_rls.sql` | ✅ applied |
| 07 | `07_b2c_storage.sql` | ✅ applied |
| 08 | `08_rls_old_tables.sql` | ⏳ source README says PENDING — verify before relying on it |
| 12 | `12_order_payment_screenshot.sql` | header says staged; live payment flow implies applied — not re-verified here |
| 13 | `13_delivery_fulfilment.sql` | header says staged; live checkout implies applied — not re-verified here |
| 16 | `16_manager_chat.sql` | applied (rider-v2 batch, 2026-12-13) |
| 18 | `18_product_image_url.sql` | ⏳ STAGED 2026-12-14 — run in the **web** project (products lives there), then populate image_url |

Also here, not migrations: `rls-audit.sql` (read-only audit queries),
`seed/seed.sql`, `seed_test_data.sql` (test seed — not business data).
