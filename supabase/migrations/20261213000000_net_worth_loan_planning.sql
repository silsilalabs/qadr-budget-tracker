-- Net Worth account inclusion opt-ins, separately valued linked accounts,
-- and loan payoff plans.
--
-- Keeps all new persistence in dedicated tables plus one nullable additive
-- column (`linked_account_id`) on `public.qadr_net_worth_items`. Does not
-- alter `public.qadr_accounts`, `public.qadr_transactions`, or existing
-- budgets/household tables, and does not change existing Net Worth totals
-- until the user explicitly opts in a tracking account or links an item.
--
-- Rollback (after rolling back the UI):
--   drop trigger if exists qadr_loan_payoff_plan_guard on public.qadr_loan_payoff_plans;
--   drop trigger if exists qadr_net_worth_inclusion_guard on public.qadr_net_worth_account_inclusions;
--   drop table if exists public.qadr_loan_payoff_plans;
--   drop table if exists public.qadr_net_worth_account_inclusions;
--   drop function if exists public.qadr_loan_payoff_plan_guard();
--   drop function if exists public.qadr_net_worth_inclusion_guard();
--   drop index if exists public.qadr_net_worth_items_user_linked_account_uidx;
--   alter table public.qadr_net_worth_items drop column if exists linked_account_id;
--   -- Restore the previous public.qadr_save_net_worth_item definition from 20261207000000_baseline.sql.

begin;

-- 1. Optional 1:1 link from a separately valued Net Worth item to an existing account
-- so the item's valuation replaces the account balance in Net Worth without double-counting.
alter table public.qadr_net_worth_items
  add column if not exists linked_account_id uuid references public.qadr_accounts(id) on delete set null;

create unique index if not exists qadr_net_worth_items_user_linked_account_uidx
  on public.qadr_net_worth_items (user_id, linked_account_id)
  where linked_account_id is not null;

-- Update atomic Net Worth item saver to accept and validate optional linked_account_id.
CREATE OR REPLACE FUNCTION public.qadr_save_net_worth_item(
  draft jsonb,
  item_id uuid DEFAULT NULL::uuid,
  operation_key text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := public.qadr_uid();
  d jsonb := coalesce($1, '{}');
  i public.qadr_net_worth_items;
  linked_id uuid := nullif(d->>'linked_account_id', '')::uuid;
  has_linked boolean := d ? 'linked_account_id';
  op_hash text := public.qadr_hash(jsonb_build_object('body', jsonb_build_object('draft', d, 'id', $2)));
  prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, $3, 'net-worth-save', op_hash);
  if prev is not null then return prev; end if;

  if linked_id is not null and not public.qadr_can_view_account(linked_id) then
    raise exception 'Choose an accessible account to link.' using errcode = '42501';
  end if;

  if $2 is not null then
    select * into i from public.qadr_net_worth_items x where x.id = $2 for update;
    if not found or i.user_id <> uid then
      raise exception 'This record belongs to another user.' using errcode = '42501';
    end if;
    update public.qadr_net_worth_items x set
      name = coalesce(d->>'name', x.name),
      kind = coalesce(d->>'kind', x.kind),
      category = coalesce(d->>'category', x.category),
      color = coalesce(d->>'color', x.color),
      emoji = case when d ? 'emoji' then nullif(d->>'emoji', '') else x.emoji end,
      notes = coalesce(d->>'notes', x.notes),
      linked_account_id = case when has_linked then linked_id else x.linked_account_id end
    where x.id = i.id;
    if (d->>'current_value')::bigint is distinct from i.current_value
       or nullif(d->>'as_of_date', '')::date is distinct from i.as_of_date then
      perform public.qadr_nw_add_snapshot(
        uid,
        i.id,
        (d->>'current_value')::bigint,
        nullif(d->>'as_of_date', '')::date,
        'Edited valuation'
      );
    end if;
  else
    insert into public.qadr_net_worth_items (
      user_id, name, kind, category, color, emoji, notes,
      current_value, as_of_date, linked_account_id
    )
    values (
      uid,
      coalesce(d->>'name', ''),
      coalesce(d->>'kind', 'asset'),
      coalesce(d->>'category', 'other_asset'),
      coalesce(d->>'color', ''),
      nullif(d->>'emoji', ''),
      coalesce(d->>'notes', ''),
      coalesce((d->>'current_value')::bigint, 0),
      coalesce(nullif(d->>'as_of_date', '')::date, current_date),
      linked_id
    )
    returning * into i;
    perform public.qadr_nw_add_snapshot(uid, i.id, i.current_value, i.as_of_date, 'Initial valuation');
  end if;
  return public.qadr_op_store(uid, $3, 'net-worth-save', op_hash, public.qadr_nw_sync(i.id));
end $function$;

-- 2. Explicit opt-in for including an off-budget (tracking-only) account in Net Worth
-- without modifying its off_budget flag or turning it into spending money.
create table if not exists public.qadr_net_worth_account_inclusions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.qadr_accounts(id) on delete cascade,
  include_in_net_worth boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qadr_net_worth_account_inclusions_user_account_key unique (user_id, account_id)
);

create index if not exists qadr_net_worth_account_inclusions_user_id_idx
  on public.qadr_net_worth_account_inclusions (user_id);

alter table public.qadr_net_worth_account_inclusions enable row level security;

create policy "own_select" on public.qadr_net_worth_account_inclusions
  as permissive for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own_insert" on public.qadr_net_worth_account_inclusions
  as permissive for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own_update" on public.qadr_net_worth_account_inclusions
  as permissive for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own_delete" on public.qadr_net_worth_account_inclusions
  as permissive for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.qadr_net_worth_inclusion_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not public.qadr_can_view_account(new.account_id) then
    raise exception 'Account is not accessible to this user.' using errcode = '42501';
  end if;
  return new;
end $function$;

create trigger qadr_net_worth_inclusion_guard
  before insert or update on public.qadr_net_worth_account_inclusions
  for each row execute function public.qadr_net_worth_inclusion_guard();

create trigger qadr_touch
  before insert or update on public.qadr_net_worth_account_inclusions
  for each row execute function public.qadr_touch();

revoke all on public.qadr_net_worth_account_inclusions from anon, authenticated;
grant select, insert, update, delete on public.qadr_net_worth_account_inclusions to authenticated;
grant select, insert, update, delete on public.qadr_net_worth_account_inclusions to service_role;
revoke execute on function public.qadr_net_worth_inclusion_guard() from public, anon, authenticated;

-- 3. Loan payoff plans linked to existing loan accounts and optional recurring schedules.
create table if not exists public.qadr_loan_payoff_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.qadr_accounts(id) on delete cascade,
  rate_type text not null check (rate_type in ('interest_free', 'fixed_apr')),
  annual_rate_bps integer null check (annual_rate_bps is null or (annual_rate_bps >= 0 and annual_rate_bps <= 100000)),
  recurring_schedule_id uuid null references public.qadr_recurring(id) on delete set null,
  payment_source_account_id uuid null references public.qadr_accounts(id) on delete set null,
  planned_payment_amount bigint null check (planned_payment_amount is null or planned_payment_amount > 0),
  payment_frequency text null check (payment_frequency is null or payment_frequency in ('weekly', 'monthly', 'quarterly', 'yearly')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qadr_loan_payoff_plans_user_account_key unique (user_id, account_id),
  constraint qadr_loan_payoff_plans_interest_free_rate_check check (
    rate_type <> 'interest_free' or annual_rate_bps is null or annual_rate_bps = 0
  ),
  constraint qadr_loan_payoff_plans_distinct_source_check check (
    payment_source_account_id is null or payment_source_account_id <> account_id
  )
);

create index if not exists qadr_loan_payoff_plans_user_id_idx
  on public.qadr_loan_payoff_plans (user_id);

alter table public.qadr_loan_payoff_plans enable row level security;

create policy "own_select" on public.qadr_loan_payoff_plans
  as permissive for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own_insert" on public.qadr_loan_payoff_plans
  as permissive for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own_update" on public.qadr_loan_payoff_plans
  as permissive for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own_delete" on public.qadr_loan_payoff_plans
  as permissive for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.qadr_loan_payoff_plan_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if not public.qadr_can_view_account(new.account_id) then
    raise exception 'Loan account is not accessible to this user.' using errcode = '42501';
  end if;
  if new.payment_source_account_id is not null and not public.qadr_can_view_account(new.payment_source_account_id) then
    raise exception 'Payment source account is not accessible to this user.' using errcode = '42501';
  end if;
  if new.recurring_schedule_id is not null and not exists (
    select 1 from public.qadr_recurring r
    where r.id = new.recurring_schedule_id and r.user_id = new.user_id and r.type <> 'income'
  ) then
    raise exception 'Linked recurring schedule must belong to the same user and be an expense or transfer.' using errcode = '23514';
  end if;
  return new;
end $function$;

create trigger qadr_loan_payoff_plan_guard
  before insert or update on public.qadr_loan_payoff_plans
  for each row execute function public.qadr_loan_payoff_plan_guard();

create trigger qadr_touch
  before insert or update on public.qadr_loan_payoff_plans
  for each row execute function public.qadr_touch();

revoke all on public.qadr_loan_payoff_plans from anon, authenticated;
grant select, insert, update, delete on public.qadr_loan_payoff_plans to authenticated;
grant select, insert, update, delete on public.qadr_loan_payoff_plans to service_role;
revoke execute on function public.qadr_loan_payoff_plan_guard() from public, anon, authenticated;

commit;
