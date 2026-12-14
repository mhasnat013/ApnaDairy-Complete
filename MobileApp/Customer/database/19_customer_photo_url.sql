-- ============================================================
-- ApnaDairy B2C — 19_customer_photo_url.sql
-- Profile-photo persistence (2026-12-14 audit): the mobile app
-- uploads to the `customer-avatars` bucket and PATCHes photo_url
-- on /api/v1/profile/, but customer_profiles had no photo_url
-- column and the bucket may not exist, so the photo never stuck.
--
-- STAGED ONLY — run in the MOBILE Supabase project SQL editor.
-- Idempotent: ADD COLUMN IF NOT EXISTS + ON CONFLICT DO NOTHING.
-- ============================================================

ALTER TABLE customer_profiles
    ADD COLUMN IF NOT EXISTS photo_url TEXT;

-- Public bucket: avatars are shown by URL in the app (getPublicUrl).
-- Writes still require an authenticated user (policy below); reads
-- are public so the picture shows everywhere without signed URLs.
INSERT INTO storage.buckets (id, name, public)
VALUES ('customer-avatars', 'customer-avatars', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "customer-avatars public read" ON storage.objects;
CREATE POLICY "customer-avatars public read"
    ON storage.objects
    FOR SELECT
    TO public
    USING (bucket_id = 'customer-avatars');

DROP POLICY IF EXISTS "customer-avatars authenticated write" ON storage.objects;
CREATE POLICY "customer-avatars authenticated write"
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (bucket_id = 'customer-avatars');

DROP POLICY IF EXISTS "customer-avatars authenticated update" ON storage.objects;
CREATE POLICY "customer-avatars authenticated update"
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (bucket_id = 'customer-avatars')
    WITH CHECK (bucket_id = 'customer-avatars');
