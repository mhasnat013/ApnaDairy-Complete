-- 53a_rider_role.sql: the rider account type for the mobile app. run this ALONE first, then 53_mobile_app.sql
-- (a new value of a type can only be used after it is saved). safe to run again.
alter type public.user_role add value if not exists 'rider';
