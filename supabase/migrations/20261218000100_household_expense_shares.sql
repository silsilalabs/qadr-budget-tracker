-- Household fix: snapshot each shared expense's split.
--
-- Until now split-mode balances were worked out in the app from the members
-- and weights the household has today, so history changed whenever someone
-- joined, left or the split weights changed. This keeps one row per person
-- per shared expense, written when the expense is shared:
--
-- * qadr_household_expense_shares(expense_id, user_id, amount): who carries
--   which part of a shared expense. The parts always add up to the expense.
-- * A new shared expense is split between the household's active members at
--   that moment, by household.split (equal when no weights are set).
-- * Editing the shared amount rescales the same people's parts. Moving the
--   expense to another household, or sharing it again after it was unshared,
--   takes a fresh snapshot. Nothing else (members joining or leaving, a weight
--   change) touches existing rows.
-- * Backfill: an existing expense is split between its payer and the members
--   who are still active and had joined by the time the expense was shared.
--   Members who have already left can't be recovered (their member rows are
--   gone), except as the payer.
--
-- The app reads the parts with the expenses and falls back to its old
-- calculation on a server without this table. Safe to re-run.

begin;

create table if not exists public.qadr_household_expense_shares (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.qadr_household_expenses(id) on delete cascade,
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  amount bigint not null check (amount > 0),
  created timestamptz not null default now()
);
create unique index if not exists qadr_household_expense_shares_user_idx
  on public.qadr_household_expense_shares (expense_id, user_id);
create index if not exists qadr_household_expense_shares_household_idx
  on public.qadr_household_expense_shares (household_id);

alter table public.qadr_household_expense_shares enable row level security;
drop policy if exists "hxs_select" on public.qadr_household_expense_shares;
create policy "hxs_select" on public.qadr_household_expense_shares for select to authenticated
  using (public.qadr_is_household_member(household_id));
revoke all on public.qadr_household_expense_shares from anon, authenticated;
grant select on public.qadr_household_expense_shares to authenticated;
grant all on public.qadr_household_expense_shares to service_role;

-- Splits total between people by weight (jsonb {user id: number}). Weights
-- that are missing, zero or not a number count as 0; when nobody has a
-- positive weight everyone counts equally. Whole units go out by largest
-- remainder (ties by user id), so the parts add up to total exactly.
create or replace function public.qadr_split_by_weight(total bigint, people uuid[], weights jsonb)
 returns table (user_id uuid, amount bigint) language plpgsql immutable set search_path to ''
as $function$
declare custom boolean;
begin
  if total is null or total <= 0 or people is null or cardinality(people) = 0 then return; end if;
  select bool_or(jsonb_typeof(weights -> p::text) = 'number' and (weights ->> p::text)::numeric > 0)
    into custom from unnest(people) p;
  return query
  with w as (
    select distinct p as uid,
           case when not coalesce(custom, false) then 1::numeric
                when jsonb_typeof(weights -> p::text) = 'number'
                     then greatest((weights ->> p::text)::numeric, 0)
                else 0::numeric end as weight
      from unnest(people) p where p is not null
  ), t as (
    select uid, weight, sum(weight) over () as total_weight from w
  ), raw as (
    select uid, total * weight / nullif(total_weight, 0) as exact from t
  ), base as (
    select uid, floor(exact)::bigint as part, exact - floor(exact) as rest from raw where exact is not null
  ), ranked as (
    select uid, part, row_number() over (order by rest desc, uid) as rnk,
           total - sum(part) over () as left_over
      from base
  )
  select uid, part + case when rnk <= left_over then 1 else 0 end
    from ranked
   where part + case when rnk <= left_over then 1 else 0 end > 0;
end $function$;

-- Writes the parts of one shared expense. people null: the household's active
-- members right now, weighted by household.split.
create or replace function public.qadr_household_snapshot_shares(
  p_expense_id uuid, people uuid[] default null, weights jsonb default null)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare e public.qadr_household_expenses; h public.qadr_households;
begin
  select * into e from public.qadr_household_expenses x where x.id = p_expense_id;
  if not found then return; end if;
  if people is null then
    select * into h from public.qadr_households x where x.id = e.household_id;
    select coalesce(array_agg(m.user_id order by m.user_id), '{}') into people
      from public.qadr_household_members m
     where m.household_id = e.household_id and m.status = 'active' and m.user_id is not null;
    if e.paid_by is not null and not e.paid_by = any(people) then
      people := people || e.paid_by;
    end if;
    weights := coalesce(h.split, '{}'::jsonb);
  end if;
  delete from public.qadr_household_expense_shares s where s.expense_id = e.id;
  insert into public.qadr_household_expense_shares (expense_id, household_id, user_id, amount)
  select e.id, e.household_id, x.user_id, x.amount
    from public.qadr_split_by_weight(e.amount, people, coalesce(weights, '{}'::jsonb)) x;
end $function$;

-- Keeps the parts in step with the shared expense (see the header).
create or replace function public.qadr_household_expense_shares_sync()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare people uuid[]; weights jsonb;
begin
  if tg_op = 'INSERT'
     or new.household_id is distinct from old.household_id
     or (old.status = 'void' and new.status = 'open') then
    perform public.qadr_household_snapshot_shares(new.id);
  elsif new.amount is distinct from old.amount then
    select array_agg(s.user_id order by s.user_id), jsonb_object_agg(s.user_id, s.amount)
      into people, weights
      from public.qadr_household_expense_shares s
     where s.expense_id = new.id and s.user_id is not null;
    if people is null then
      perform public.qadr_household_snapshot_shares(new.id);
    else
      perform public.qadr_household_snapshot_shares(new.id, people, weights);
    end if;
  end if;
  return null;
end $function$;

drop trigger if exists qadr_household_expense_shares_sync on public.qadr_household_expenses;
create trigger qadr_household_expense_shares_sync
  after insert or update of household_id, amount, status on public.qadr_household_expenses
  for each row execute function public.qadr_household_expense_shares_sync();

-- Backfill expenses that have no parts yet.
do $$
declare e record; people uuid[]; weights jsonb;
begin
  for e in select x.id, x.household_id, x.paid_by, x.created
             from public.qadr_household_expenses x
            where not exists (select 1 from public.qadr_household_expense_shares s where s.expense_id = x.id) loop
    select coalesce(array_agg(m.user_id order by m.user_id), '{}') into people
      from public.qadr_household_members m
     where m.household_id = e.household_id and m.status = 'active' and m.user_id is not null
       and coalesce(m.joined_at, m.created) <= e.created;
    if e.paid_by is not null and not e.paid_by = any(people) then
      people := people || e.paid_by;
    end if;
    select coalesce(h.split, '{}'::jsonb) into weights from public.qadr_households h where h.id = e.household_id;
    perform public.qadr_household_snapshot_shares(e.id, people, weights);
  end loop;
end $$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_split_by_weight', 'qadr_household_snapshot_shares',
                               'qadr_household_expense_shares_sync') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

commit;
