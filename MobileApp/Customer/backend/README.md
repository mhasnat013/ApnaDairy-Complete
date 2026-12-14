# ApnaDairy B2C — Backend (FastAPI + Supabase)

REST API for the customer mobile app. Python/FastAPI talks to Supabase
(Postgres + Auth + Storage). The React Native app calls THESE endpoints —
it never talks to Supabase directly except via the backend
(auth tokens are Supabase JWTs, validated here).

## Run it (Windows)

```bat
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
REM fill .env with the values from CHATGPT-HANDOFF.md §6
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

API docs: http://localhost:8000/docs

## Layout

```
backend/
  app/
    main.py            # app factory, CORS, router mount, /health
    core/              # security (JWT), dependencies
    db/                # Supabase client singleton
    models/            # table reference per feature (DDL lives in db_schema/)
    schemas/           # Pydantic request/response models per feature
    api/v1/            # REST routers per feature (auth, verification, home …)
    services/          # business logic per feature (calls Supabase)
  db_schema/           # SQL run in Supabase SQL Editor, in order:
                       # 05_b2c_tables → 06_b2c_rls → 07_b2c_storage →
                       # 08_rls_old_tables → 09 → 11_rider_tables →
                       # 12_order_payment_screenshot → 13_delivery_fulfilment
                       # (lives in database/customer/; 01–04 empty design-doc
                       # placeholders removed 2026-12-04)
```

## Scope

B2C ONLY. No B2B routers, services, or tables.

## Restructure deploy note (2026-12-14)

This service (customer + rider routers mounted together) deploys from
`MobileApp/Customer/backend/` as the Vercel root directory.
Entrypoint: `api/index.py` (`from app.main import app`, Vercel Python
ASGI — no Mangum). No `vercel.json` existed in the source and none was
added; set the Vercel framework preset to **FastAPI** (or leave
auto-detect) with `requirements.txt` at this root. Env var names are
unchanged. Farmer is a separate service at `../../Farmer/backend/`
(its own `api/index.py` + `vercel.json`); Rider has no separate
service — see `../../Rider/backend/README.md`.
