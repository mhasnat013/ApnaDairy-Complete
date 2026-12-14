# Rider database — mobile Supabase project

Project: **mobile** `bxsvnamareirdgjqngba` ("ApnaDairy Mobile App") —
same project as `../../Customer/database/`; numbering is one shared
sequence (05–08, 12, 13, 16 are in Customer/database; no `10_*.sql`
exists in the sources). Run in the Supabase SQL Editor as project
owner, in numeric order.

| Order | File | Applied status (as known 2026-12-14) |
|---|---|---|
| 09 | `09_customer_deliveries_updated_at.sql` | unknown — code is best-effort without it |
| 11 | `11_rider_tables.sql` | header says staged; live rider role implies applied — not re-verified here |
| 14 | `14_rider_live_location.sql` | header says NOT APPLIED at staging; later status unknown, code degrades without it |
| 15 | `15_rider_dispatch.sql` | applied (rider-v2 batch, 2026-12-13) |
| 17 | `17_delivery_status_dispatched.sql` | staged 2026-12-13 for manual apply in mobile SQL editor; code is fail-open before/after — applied status unconfirmed |

No SQL was needed for SuperAdmin rider/customer approvals or the
rider-perf fix (2026-12-13 overlays).
