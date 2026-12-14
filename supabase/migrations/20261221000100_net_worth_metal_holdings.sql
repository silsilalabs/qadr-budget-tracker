-- Precious metals valued by weight in Net Worth.
--
-- A Net Worth item (usually in the "Gold & Precious Metals" category) can carry one
-- metal holding: the metal, its purity as fineness in parts per thousand, its weight in
-- whole milligrams and, optionally, what was paid. The app values the item from the live
-- metal price and records each day's value as an ordinary valuation, so totals, history
-- and snapshots keep working unchanged.
--
-- Additive only: one new table, one helper function and two trigger functions. Nothing
-- existing changes. Safe to run once; it stops at the first statement if it was run before.
--
-- Rollback (after rolling back the UI):
--   drop table if exists public.qadr_net_worth_metal_holdings;
--   drop function if exists public.qadr_net_worth_metal_holding_guard();
--   drop function if exists public.qadr_is_metal_purity(text, smallint);

begin;

-- The hallmarked purities the app offers. Keep in step with METAL_STANDARDS in src/metalHoldings.ts.
create function public.qadr_is_metal_purity(metal text, fineness smallint)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case metal
    when 'gold' then fineness in (999, 916, 875, 750, 585, 375)
    when 'silver' then fineness in (999, 958, 925, 900, 800)
    when 'platinum' then fineness in (999, 950, 900, 850)
    when 'palladium' then fineness in (999, 950, 500)
    else false
  end
$function$;

create table public.qadr_net_worth_metal_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id uuid not null references public.qadr_net_worth_items(id) on delete cascade,
  metal text not null check (metal in ('gold', 'silver', 'platinum', 'palladium')),
  fineness smallint not null,
  weight_mg bigint not null check (weight_mg > 0 and weight_mg <= 1000000000),
  -- Everything paid, in the same minor units as the item's value. Null when not known.
  cost bigint check (cost is null or cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint qadr_net_worth_metal_holdings_item_key unique (item_id),
  constraint qadr_net_worth_metal_holdings_purity check (public.qadr_is_metal_purity(metal, fineness))
);

create index qadr_net_worth_metal_holdings_user_id_idx
  on public.qadr_net_worth_metal_holdings (user_id);

alter table public.qadr_net_worth_metal_holdings enable row level security;

create policy "own_select" on public.qadr_net_worth_metal_holdings
  as permissive for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own_insert" on public.qadr_net_worth_metal_holdings
  as permissive for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "own_update" on public.qadr_net_worth_metal_holdings
  as permissive for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "own_delete" on public.qadr_net_worth_metal_holdings
  as permissive for delete to authenticated
  using (user_id = (select auth.uid()));

-- A holding may only hang off one of its owner's own asset items.
create function public.qadr_net_worth_metal_holding_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not exists (
    select 1 from public.qadr_net_worth_items i
    where i.id = new.item_id and i.user_id = new.user_id and i.kind = 'asset'
  ) then
    raise exception 'Choose one of your own assets for this metal.' using errcode = '42501';
  end if;
  return new;
end $function$;

create trigger qadr_net_worth_metal_holding_guard
  before insert or update on public.qadr_net_worth_metal_holdings
  for each row execute function public.qadr_net_worth_metal_holding_guard();

create trigger qadr_touch
  before insert or update on public.qadr_net_worth_metal_holdings
  for each row execute function public.qadr_touch_net_worth_planning();

revoke all on public.qadr_net_worth_metal_holdings from anon, authenticated;
grant select, insert, update, delete on public.qadr_net_worth_metal_holdings to authenticated;
grant select, insert, update, delete on public.qadr_net_worth_metal_holdings to service_role;
revoke execute on function public.qadr_net_worth_metal_holding_guard() from public, anon, authenticated;

commit;
