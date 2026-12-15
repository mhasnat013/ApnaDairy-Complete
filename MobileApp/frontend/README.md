# ApnaDairy MobileApp — frontend (unified Expo project)

One Expo app for all three roles (Customer, Farmer, Rider), restructured
2026-12-14 so each role's real code lives in its own folder while the app
still builds and runs as a single project from here.

## Layout

```
MobileApp/
  frontend/                  <- THE Expo project root (run everything here)
    app/                     <- expo-router routes ONLY: thin re-exports
    shared/                  <- code used by more than one role
      screens/               <- root layout, index, (auth), auth/callback, welcome
      components/            <- common/ UI kit + BootSplash, SplashScreen,
                                LiveMap, FloatingChatButton, ProfilePhotoPicker
      theme/  i18n/  api/  utils/  types/  services/ (authService, http)
      web-shims.ts
    assets/                  <- all images (icon, splash bottle, products, ...)
    app.json  package.json  tsconfig.json  babel.config.js
    metro.config.js  tailwind.config.js  global.css  eas.json  vercel.json
  Customer/frontend/         <- real customer code
    screens/                 <- was app/(customer)/...
    components/              <- was src/components/customer + marketplace
    services/                <- was src/services/customer + customerAuthService,
                                deliveryFee
    types/customerModels.ts
  Farmer/frontend/           <- real farmer code
    screens/                 <- was app/(tabs)/... plus chat, complaints,
                                documents, milk, notifications, onboarding,
                                payments, profile, sales, verification
    services/                <- farmer services (dashboard, milk, sales, ...)
    types/farmerModels.ts
  Rider/frontend/            <- real rider code
    screens/                 <- was app/(rider)/...
    components/              <- RideCard, RiderSplash
    services/                <- riderService, riderLocationService
```

## How routing works

expo-router only scans `frontend/app/`. Every file there is a one-line
re-export of the real screen, e.g. `app/(customer)/home.tsx` contains:

```ts
export { default } from '@customer/screens/home';
```

Route URLs are unchanged. To edit a screen, edit the real file in the role
folder — never add logic to the re-export. To add a screen, create the real
file in the role's `screens/` folder and add a matching thin re-export under
`app/` at the route path you want.

## Import aliases

Defined in `tsconfig.json` (`paths`) and honoured by Metro
(`metro.config.js` adds the role folders to `watchFolders` and points
`nodeModulesPaths` at this project's `node_modules`, since the role folders
have none of their own):

| Alias         | Points to               |
|---------------|-------------------------|
| `@/...`       | `MobileApp/frontend/` (assets, global.css) |
| `@shared/...` | `MobileApp/frontend/shared/` |
| `@customer/...` | `MobileApp/Customer/frontend/` |
| `@farmer/...` | `MobileApp/Farmer/frontend/` |
| `@rider/...`  | `MobileApp/Rider/frontend/` |

All cross-folder imports use these aliases (no `../../../` chains).
`tailwind.config.js` content globs cover `app/`, `shared/` and all three
role folders, so NativeWind classes work everywhere.

`tsconfig.json` also has a `"*"` paths fallback
(`./node_modules/@types/*`, then `./node_modules/*`) so `tsc` finds package
types from role-folder files, whose `node_modules` walk-up never reaches
this project. Because Metro honours tsconfig paths too, `metro.config.js`
pins the runtime `react`/`react/*` imports to the real package (otherwise
they would resolve to `@types/react`) and delegates everything else to the
default resolver. Inside each role folder, code is grouped by functionality
— `screens/` (feature subfolders kept, e.g. `orders/`, `profile/`,
`marketplace/`), `components/`, `services/`, `types/` — exactly the
grouping the app already had, just under Customer/Farmer/Rider.

## Run / verify

From this folder (`MobileApp/frontend`):

```bash
npm install --legacy-peer-deps
npx tsc --noEmit
npx expo export --platform web   # build check
npx expo start                   # dev server / Expo Go QR
```

Environment variables are unchanged — copy `.env.example` to `.env` and fill
in (`EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_B2C_API_URL`, Supabase URL/anon keys).
Never commit `.env`.

## Notes

- Functionally identical to the pre-restructure app: same screens, theme
  (original forest/amber), EN+UR strings, API base URLs and env names.
  Only file locations and import paths changed.
- A few pre-existing cross-role imports remain, via alias: shared auth
  screens use `@customer/services/...` and `@rider/services/riderService`;
  customer profile/security uses `@farmer/services/farmerService`; farmer
  chat uses `@customer/services/chatService`. They were already shared in
  practice before the restructure.
- Binary assets all live in `frontend/assets/` (see app.json icon/splash/
  adaptive-icon/favicon). Unreferenced pre-v123 duplicate PNGs and
  `assets/splash-v123.png` / `assets/logo-v123.png` were deleted in the
  2026-12-15 ponytail audit (the `-v123` files in use stay).
