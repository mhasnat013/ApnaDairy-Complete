-- ============================================================
-- 54_push_tokens.sql — Expo push tokens (mobile project)
-- Run once in the Supabase SQL editor (mobile project). Idempotent.
-- Until this runs, the backend push hook fails open and only the
-- in-app notifications (customer_notifications) work.
--
-- ALSO NEEDED before a phone actually rings (one-time, on the laptop):
--   1. eas init            (writes extra.eas.projectId into app.json —
--                           the app cannot mint a push token without it)
--   2. Firebase console: create an Android app for
--      com.hasnatfakhar.apnadairy, download google-services.json into
--      MobileApp/frontend/, set android.googleServicesFile in app.json.
--   3. eas credentials     (upload the FCM V1 service-account key so
--                           Expo can relay to Android; iOS needs an
--                           APNs key the same way)
--   4. Rebuild the APK (push does not work in Expo Go on Android).
-- ============================================================

CREATE TABLE IF NOT EXISTS push_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL,            -- customer_profiles.id or rider_profiles.id
    role       TEXT NOT NULL DEFAULT 'customer'
               CHECK (role IN ('customer', 'rider')),
    token      TEXT NOT NULL UNIQUE,     -- ExponentPushToken[...]
    platform   TEXT NOT NULL DEFAULT 'android'
               CHECK (platform IN ('android', 'ios')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_tokens_user ON push_tokens (user_id);

-- Backend (service role) only: no anon/authenticated policies.
ALTER TABLE push_tokens ENABLE ROW LEVEL SECURITY;
