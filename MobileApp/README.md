# ApnaDairy MobileApp

One mobile app for all three roles — Customer, Farmer, Rider — organized by role.
The web admin lives separately on the `main` branch.

```
MobileApp/
  frontend/            Single Expo app root (app.json, package.json, assets,
                       app/ route files, shared/ code used by all roles)
  Customer/
    frontend/          Customer screens, components, services (by feature)
    backend/           Customer FastAPI service (rider endpoints mounted here)
    database/          Customer SQL (mobile Supabase project)
  Farmer/
    frontend/          Farmer screens, services (by feature)
    backend/           Farmer FastAPI service
    database/          Farmer SQL (web Supabase project)
  Rider/
    frontend/          Rider screens, components, services (by feature)
    backend/           Rider router package (mounted by Customer/backend)
    database/          Rider SQL (mobile Supabase project)
```

## How it fits together

- `frontend/app/` holds thin route files that re-export the real screens from
  `Customer/frontend`, `Farmer/frontend`, `Rider/frontend`, and `frontend/shared`.
- Imports use aliases: `@shared/*`, `@customer/*`, `@farmer/*`, `@rider/*`
  (see `frontend/tsconfig.json` and `frontend/metro.config.js`).
- Role is chosen at signup; one APK serves everyone.

## Run / build

```powershell
cd MobileApp\frontend
npm install --legacy-peer-deps
npx expo start --web        # local web view, port 8081
eas build --platform android --profile preview   # APK + universal install link
```

Backends run locally with Uvicorn from `Customer/backend` (port 8001) and
`Farmer/backend` (port 8000). Each folder has its own README with details.
