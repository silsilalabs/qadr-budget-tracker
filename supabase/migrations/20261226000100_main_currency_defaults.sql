-- Each user's main currency (qadr_user_settings.reporting_currency) is the
-- default for what they create, instead of AED.
--
-- 1. A new account with no currency takes its owner's main currency.
-- 2. A new household with no currency takes its creator's main currency.
-- 3. qadr_insert_transaction kept a foreign amount's currency only when it was
--    not AED, so an AED purchase on a USD card lost its currency. It now drops
--    the original currency only when it matches the account's own.
--
-- Existing rows keep their currency, and a user with no settings row (or one
-- that still says AED) gets AED as before.

create or replace function public.qadr_main_currency(uid uuid)
 returns text
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select coalesce(
    (select s.reporting_currency from public.qadr_user_settings s where s.user_id = uid),
    'AED')
$function$;

revoke all on function public.qadr_main_currency(uuid) from public;
revoke all on function public.qadr_main_currency(uuid) from anon, authenticated;

-- Fills in the currency before the column's NOT NULL check runs. The column
-- defaults are dropped below, so "no currency given" arrives here as null.
create or replace function public.qadr_default_account_currency()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if nullif(trim(coalesce(new.currency, '')), '') is null then
    new.currency := public.qadr_main_currency(new.user_id);
  end if;
  return new;
end $function$;

create or replace function public.qadr_default_household_currency()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if nullif(trim(coalesce(new.currency, '')), '') is null then
    new.currency := public.qadr_main_currency(new.owner_id);
  end if;
  return new;
end $function$;

revoke all on function public.qadr_default_account_currency() from public;
revoke all on function public.qadr_default_household_currency() from public;

alter table public.qadr_accounts alter column currency drop default;
alter table public.qadr_households alter column currency drop default;

drop trigger if exists qadr_default_currency on public.qadr_accounts;
create trigger qadr_default_currency
  before insert on public.qadr_accounts
  for each row execute function public.qadr_default_account_currency();

drop trigger if exists qadr_default_currency on public.qadr_households;
create trigger qadr_default_currency
  before insert on public.qadr_households
  for each row execute function public.qadr_default_household_currency();

CREATE OR REPLACE FUNCTION public.qadr_insert_transaction(uid uuid, v jsonb)
 RETURNS public.qadr_transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.qadr_transactions;
  acc_currency text;
begin
  if v is null or jsonb_typeof(v) <> 'object' then raise exception 'Invalid transaction.' using errcode = '22023'; end if;
  select a.currency into acc_currency from public.qadr_accounts a
   where a.id = nullif(v->>'account_id','')::uuid;
  insert into public.qadr_transactions (id, user_id, type, amount, account_id, to_account_id, category_id, date,
      payee, notes, tags, splits, original_amount, original_currency, fx_rate,
      fx_status, fx_source, fx_rate_date, to_amount)
  values (coalesce(nullif(v->>'id','')::uuid, gen_random_uuid()), uid, v->>'type', (v->>'amount')::bigint,
      nullif(v->>'account_id','')::uuid, nullif(v->>'to_account_id','')::uuid, nullif(v->>'category_id','')::uuid,
      coalesce(nullif(v->>'date','')::date, current_date), coalesce(v->>'payee',''), coalesce(v->>'notes',''),
      coalesce(v->'tags','[]'::jsonb), coalesce(v->'splits','[]'::jsonb),
      nullif(v->>'original_amount','')::numeric,
      nullif(nullif(upper(v->>'original_currency'),''), upper(coalesce(acc_currency, ''))),
      nullif(v->>'fx_rate','')::numeric,
      coalesce(nullif(v->>'fx_status',''), 'exact'), nullif(v->>'fx_source',''),
      nullif(v->>'fx_rate_date','')::date, nullif(v->>'to_amount','')::bigint)
  returning * into r;
  return r;
end $function$;
