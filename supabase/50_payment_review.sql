-- 50: the admin can turn down a payment that did not arrive (wrong or unknown transaction id).
-- run after 49_final_ai.sql (safe to run again).
-- the bill stays due, the seller is told why (bell and email) and can send the payment again from Billing.
create or replace function public.reject_payment(p_invoice uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v       public.center_invoices;
  v_owner uuid;
begin
  if not public.is_admin() then raise exception 'only an admin can do this'; end if;
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'write why the payment was not accepted'; end if;
  select * into v from center_invoices where id = p_invoice for update;
  if v.id is null then raise exception 'bill not found'; end if;
  if v.status <> 'due' or v.submitted_at is null then raise exception 'there is no payment waiting on this bill'; end if;

  update center_invoices set submitted_at = null, payment_method = null, payment_ref = null where id = p_invoice;
  select user_id into v_owner from area_managers where id = v.area_manager_id;
  perform public.notify(v_owner, 'bill', 'Payment not received: ' || v.description,
    'ApnaDairy could not find your payment of ' || public.fmt_rs(v.amount) || ' (transaction ID ' || coalesce(v.payment_ref, '-') || '). '
    || trim(p_reason) || '. Check it and send the payment again from Billing.', '/manager/billing', true);
end;
$$;
revoke all on function public.reject_payment(uuid, text) from public, anon;
grant execute on function public.reject_payment(uuid, text) to authenticated;
