-- Security audit hardening.
-- 1. qadr_update_transactions used the pre-household rule (author OR can edit
--    the source account), so a former member could still change rows they wrote
--    on a household account, and an editor could rewrite another member's
--    Joint -> private card transfer. Use the same rule as the tx_update policy,
--    before and after the change.
-- 2. Push subscription endpoints must look like a public HTTPS push service, so
--    the push-test function can't be pointed at internal hosts.
-- 3. Drop table privileges the API roles never need.
begin;

create or replace function public.qadr_update_transactions(rows jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); v jsonb; t public.qadr_transactions; out jsonb := '[]';
begin
  if jsonb_typeof($1) <> 'array' then raise exception 'rows must be an array' using errcode = '22023'; end if;
  for v in select value from jsonb_array_elements($1) loop
    select * into t from public.qadr_transactions x where x.id = (v->>'id')::uuid for update;
    if not found then raise exception 'Transaction not found.' using errcode = 'P0002'; end if;
    if not public.qadr_can_edit_transaction(t.id) then
      raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    update public.qadr_transactions x set
      type = coalesce(v->>'type', x.type),
      amount = coalesce((v->>'amount')::bigint, x.amount),
      account_id = coalesce(nullif(v->>'account_id','')::uuid, x.account_id),
      to_account_id = case when v ? 'to_account_id' then nullif(v->>'to_account_id','')::uuid else x.to_account_id end,
      category_id = case when v ? 'category_id' then nullif(v->>'category_id','')::uuid else x.category_id end,
      date = coalesce(nullif(v->>'date','')::date, x.date),
      payee = coalesce(v->>'payee', x.payee),
      notes = coalesce(v->>'notes', x.notes),
      tags = coalesce(v->'tags', x.tags),
      splits = coalesce(v->'splits', x.splits)
    where x.id = t.id returning * into t;
    -- Same as the policy's WITH CHECK: can't move a row onto accounts you can't edit.
    if not public.qadr_can_edit_transaction(t.id) then
      raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
    out := out || jsonb_build_array(to_jsonb(t));
  end loop;
  return out;
end $function$;
revoke execute on function public.qadr_update_transactions(jsonb) from public, anon;
grant execute on function public.qadr_update_transactions(jsonb) to authenticated;

-- HTTPS, a DNS name with an alphabetic top-level label (so no IPv4/IPv6
-- literals), no userinfo, optional port, printable ASCII path, and no
-- local-only names. NOT VALID: existing rows are left alone (push-test also
-- checks every endpoint before sending), new and changed rows are checked.
alter table public.qadr_push_subscriptions drop constraint if exists qadr_push_subscriptions_endpoint_check;
alter table public.qadr_push_subscriptions add constraint qadr_push_subscriptions_endpoint_check check (
  length(endpoint) <= 2048
  and endpoint ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[!-~]*)?$'
  and lower(substring(endpoint from '^https://([^/:]+)')) ~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$'
  and lower(substring(endpoint from '^https://([^/:]+)')) !~ '(^|\.)(localhost|local|internal|localdomain|home\.arpa|in-addr\.arpa|ip6\.arpa)$'
) not valid;

-- Table privileges: anon gets nothing; authenticated never needs TRUNCATE,
-- TRIGGER or REFERENCES; the FX cache is written only by the fx-rate function
-- (service_role). service_role grants are untouched.
do $$
declare r record;
begin
  for r in select c.relname from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
             and c.relname like 'qadr\_%' loop
    execute format('revoke all on table public.%I from anon', r.relname);
    execute format('revoke truncate, trigger, references on table public.%I from authenticated', r.relname);
  end loop;
end $$;
revoke insert, update, delete on table public.qadr_fx_rates from authenticated;
grant select on table public.qadr_fx_rates to authenticated;

commit;
