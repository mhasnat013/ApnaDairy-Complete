# DB schema — run in Supabase SQL Editor, IN ORDER
# (01–04 were empty design-doc placeholders with no SQL statements,
#  superseded by 05–08; removed 2026-12-04.)
1. 05_b2c_tables.sql — 8 new tables + ENABLE RLS + REVOKE + GRANT service_role ✅ applied
2. 06_b2c_rls.sql — owner policies for the 8 new tables ✅ applied
3. 07_b2c_storage.sql — 3 private buckets, service_role-only ✅ applied
4. 08_rls_old_tables.sql — RLS hardening for the 7 OLD tables
   (customer_orders, customer_addresses, customer_carts, customer_cart_items,
   customer_deliveries, customer_complaints, customer_notifications).
   ⏳ PENDING — Hasnat: paste into SQL Editor on the MOBILE project and Run.
   Rerun-safe. Verify with the check queries in ~/workspace/audit/rls-report.md §3.

Dashboard (MOBILE project): https://supabase.com/dashboard/project/bxsvnamareirdgjqngba → SQL Editor.
