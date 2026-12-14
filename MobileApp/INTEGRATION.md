# ApnaDairy integration map — Aqsa web + mobile (v1.2.1)

One system, three faces. Nothing here changes Aqsa's site or any key.

## Faces
- Aqsa web: https://apnadairy-psi.vercel.app/ (landing + web portals;
  her AI model `.bin`, ~1.17 MB, is still served from her site)
- Mobile: this Expo app (Customer + Farmer + Rider, one APK)
- Web admin/main branch: merged Aqsa work (2026-12-10, 50 files @ dbe149d)

## Shared data (updates together)
- **Web Supabase `aquatwwnpvnmirkqnhlp`** — the single source for milk:
  `milk_collections` (IoT readings, AI score/grade/risks, AI price,
  status, payment, device_serial), `farmers`, `area_managers`,
  `farmer_payouts`, `notifications`, `shop_orders`.
  Farmer mobile reads/writes it through the Farmer API; customer
  marketplace `ai_reading` is read from the same accepted
  `milk_collections` rows — so a manager's test on web appears on the
  farmer's phone and as the AI grade on customer products.
- **Mobile Supabase `bxsvnamareirdgjqngba`** — customer/rider accounts,
  orders, deliveries, rider live location.
- APIs: Farmer `https://apna-dairy-complete-api.vercel.app`,
  Customer `https://apna-dairy-customer-api-hashes1.vercel.app`
  (see `frontend/eas.json`). Both backends already allow CORS from
  `https://apnadairy-psi.vercel.app`.

## AI grading — one decision
Aqsa's final model gives one decision: **accept / process soon / hold /
retest / reject**. Mobile now shows exactly that one decision on the
farmer offer screen and collection history. The backend derives it only
from the real stored result (freshness score + adulteration/spoilage
risk on `milk_collections`); it is `null` until the milk is tested.
The `.bin` model itself still runs/serves from Aqsa's site — mobile does
not download or replace it, and no key was changed.

## Retest
Farmer "Request retest" (offer screen) → `POST /api/v1/farmer/sales/{id}/retest-request`
→ real `notifications` row for the manager (`kind=retest_request`,
link `/collections/{id}`). Offer stays open; no sale column overwritten.

## Blocked / unconfirmed (ask Aqsa, do not guess)
- SQL 49/50 applied-status on the web project: unconfirmed. Mobile uses
  only columns already documented live on `milk_collections`, so it works
  either way; any new decision/retest columns from 49/50 are NOT read yet.
- AI `.bin` hosting: still on Aqsa's site; moving it needs her word.
- Manager/admin screens (IoT devices admin, record milk, collection,
  billing) live on web; mobile has no manager role — farmer equivalents
  (device serial on the test result, collection history, payments/billing)
  are in the app. Manager starts/tests sales from web, farmer decides
  on mobile, customer sees the grade — same rows throughout.
