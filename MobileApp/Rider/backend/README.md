# Rider backend — mounted by the Customer service (NOT a separate deploy)

There is **no separate Rider FastAPI service**. The rider routers live in
`MobileApp/Customer/backend/` and are mounted there
(`app/api/v1/router.py` includes `rider.router`,
`rider_portal.router` and `rider_portal.dispatch_router` under
`/api/v1`). The mobile app calls rider endpoints on the **customer API
base URL**. Do not split this into its own Vercel project.

This folder is a **reference copy** of the rider package, mirroring the
Customer/backend layout, for ownership/readability in the restructure:

```
app/api/v1/rider.py            # legacy rider endpoints
app/api/v1/rider_portal.py     # rider portal + dispatch routers
app/schemas/rider.py
app/schemas/rider_portal.py
app/services/rider_service.py
app/services/rider_portal_service.py
```

Canonical, deployable copies are in `../../Customer/backend/` — edit
there; keep this copy in sync (or delete it if it drifts). Rider
approval is a staff endpoint in the same service
(`POST /api/v1/staff/riders/{rider_id}/verify`, SuperAdmin web).

## Endpoints (all under `/api/v1`, served by Customer/backend)

Legacy (`rider.py`, prefix `/rider`):
- `GET /rider/order/{order_id}`
- `POST /rider/deliveries/{delivery_id}/location`
- `POST /rider/deliveries/{delivery_id}/message`
- `POST /rider/deliveries/{delivery_id}/rate`

Portal (`rider_portal.py`, prefix `/rider-portal`):
- `GET /rider-portal/me`, `PUT /rider-portal/profile`
- `GET /rider-portal/documents`, `POST /rider-portal/documents`
- `POST /rider-portal/submit-verification`
- `GET /rider-portal/rides/available`, `GET /rider-portal/rides/active`,
  `GET /rider-portal/rides`
- `POST /rider-portal/rides/{delivery_id}/accept`
- `POST /rider-portal/rides/{ride_id}/status`
- `POST /rider-portal/rides/{ride_id}/cancel`
- `POST /rider-portal/rides/{ride_id}/location`
- `GET|POST /rider-portal/rides/{ride_id}/messages`
- `GET /rider-portal/performance`, `GET /rider-portal/notifications`

Dispatch (`rider_portal.py` dispatch_router, prefix `/rider`):
- `POST /rider/availability`, `GET /rider/incoming`
- `POST /rider/incoming/{order_id}/accept`
- `POST /rider/incoming/{order_id}/decline`
- `GET /rider/current`
- `POST /rider/rides/{ride_id}/status`
- `POST /rider/rides/{ride_id}/location`
- `GET /rider/rides/{ride_id}/live`

Staff (same service, `app/api/v1/staff.py`): `GET /staff/riders`,
`POST /staff/riders/{rider_id}/verify`,
`GET /staff/unassigned-deliveries` (all under `/api/v1`).

Env vars: same as Customer/backend (no rider-only vars).
Database: `../database/` (mobile Supabase project).
