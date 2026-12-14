-- Explicitly owned budgets use a dedicated, default-off API and a separate
-- category namespace. Existing personal/shared rows are not converted.
begin;

create extension if not exists btree_gist with schema extensions;
alter table public.qadr_budgets add column household_owned boolean not null default false,
  alter column user_id drop not null;
alter table public.qadr_budgets add constraint qadr_budget_ownership_check check (
  (household_owned and household_id is not null and user_id is null)
  or (not household_owned and user_id is not null)
);
alter table public.qadr_budgets add constraint qadr_owned_budget_period_check check (
  not household_owned or (
    start_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and start_month between '1970-01' and '2100-12'
    and (end_month is null or (end_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
      and end_month between start_month and '2100-12'))
  )
);

-- Month labels are monotonic. Inclusive end, and NULL remains unbounded.
-- The partial predicate keeps legacy rows (even invalid legacy labels) out.
set local search_path = public, extensions;
alter table public.qadr_budgets add constraint qadr_owned_budget_category_period_excl
  exclude using gist (category_id with =, int4range(
    replace(start_month, '-', '')::integer,
    replace(end_month, '-', '')::integer, '[]'
  ) with &&) where (household_owned);
reset search_path;

alter table public.qadr_owned_category_rollout
  add column budget_enabled boolean not null default false;

create policy "legacy_budget_rows_only" on public.qadr_budgets
  as restrictive for all to authenticated
  using (not household_owned) with check (not household_owned);
revoke truncate, trigger on public.qadr_budgets from anon, authenticated, service_role;

-- Direct API requests, including service-role REST, cannot create an owned row.
-- The scoped RPC executes as the migration owner and still checks role/gates.
create function public.qadr_owned_budget_creation_guard()
returns trigger language plpgsql set search_path to ''
as $$
begin
  if new.household_owned and current_user in ('authenticated', 'anon', 'service_role') then
    raise exception 'Use the household budget workflow.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.qadr_owned_budget_creation_guard() from public, anon, authenticated, service_role;
create trigger qadr_owned_budget_creation_guard before insert on public.qadr_budgets
  for each row execute function public.qadr_owned_budget_creation_guard();

-- Budget links have a scoped definer writer now; the generic legacy category
-- guard remains in place for every other table.
create function public.qadr_owned_budget_identity_guard()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare owned_category_home uuid;
begin
  if tg_op = 'UPDATE' then
    if new.household_owned is distinct from old.household_owned
      or (old.household_owned and new.household_id is distinct from old.household_id) then
      raise exception 'Budget ownership cannot be changed.' using errcode = '42501';
    end if;
  end if;
  select c.household_id into owned_category_home from public.qadr_categories c
    where c.id = new.category_id and c.household_owned;
  if new.household_owned then
    if owned_category_home is null or owned_category_home is distinct from new.household_id then
      raise exception 'Choose a category owned by this household.' using errcode = '42501';
    end if;
  elsif owned_category_home is not null then
    if tg_op = 'INSERT' or new.category_id is distinct from old.category_id
      or (new.household_id is distinct from old.household_id and new.household_id is not null) then
      raise exception 'This category needs a household-owned budget.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and not old.household_owned
    and new.category_id is distinct from old.category_id and exists (
      select 1 from public.qadr_categories c where c.id = old.category_id and c.household_owned
    ) then
    raise exception 'Household category links need a compatible workflow.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.qadr_owned_budget_identity_guard() from public, anon, authenticated, service_role;
drop trigger qadr_protect_owned_category_link on public.qadr_budgets;
create trigger qadr_owned_budget_identity_guard before insert or update of household_id, household_owned, category_id
  on public.qadr_budgets for each row execute function public.qadr_owned_budget_identity_guard();

-- The legacy share RPC is security definer: it must not trust table RLS or a
-- nullable author comparison. Owned rows are never eligible for sharing.
create or replace function public.qadr_share_budget(budget_id uuid, household_id uuid default null)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare uid uuid := public.qadr_uid(); b public.qadr_budgets;
begin
  select * into b from public.qadr_budgets x where x.id = $1 and not x.household_owned for update;
  if not found or b.user_id is distinct from uid then
    raise exception 'This record belongs to another user.' using errcode = '42501';
  end if;
  perform public.qadr_check_can_share(uid, $2);
  if $2 is not null then perform public.qadr_share_categories(uid, $2, array[b.category_id]); end if;
  update public.qadr_budgets x set household_id = $2 where x.id = b.id returning * into b;
  return to_jsonb(b);
end;
$$;

create function public.qadr_list_owned_budgets(p_household_id uuid)
returns setof public.qadr_budgets language plpgsql stable security definer set search_path to ''
as $$
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  return query select b.* from public.qadr_budgets b
    where b.household_owned and b.household_id = p_household_id
    order by b.start_month, b.id;
end;
$$;

create function public.qadr_save_owned_budget(
  p_household_id uuid, p_category_id uuid, p_amount bigint,
  p_start_month text, p_end_month text default null, p_id uuid default null
)
returns public.qadr_budgets language plpgsql security definer set search_path to ''
as $$
declare saved public.qadr_budgets;
begin
  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner', 'editor')
    for share;
  if not found then raise exception 'Household editor role required.' using errcode = '42501'; end if;
  perform 1 from public.qadr_owned_category_rollout
    where singleton and enabled and budget_enabled for share;
  if not found then raise exception 'Household-owned budgets are not enabled.' using errcode = '55000'; end if;
  perform 1 from public.qadr_categories c
    where c.id = p_category_id and c.household_owned and c.household_id = p_household_id
    for share;
  if not found then raise exception 'Choose a category owned by this household.' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 0 or p_amount > 100000000000 then
    raise exception 'Choose a valid budget amount.' using errcode = '23514';
  end if;
  if p_start_month is null or p_start_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
     or p_start_month not between '1970-01' and '2100-12'
     or (p_end_month is not null and (p_end_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
          or p_end_month not between p_start_month and '2100-12')) then
    raise exception 'Choose a valid month range.' using errcode = '23514';
  end if;
  if p_id is null then
    insert into public.qadr_budgets
      (household_owned, household_id, user_id, category_id, amount, start_month, end_month)
      values (true, p_household_id, null, p_category_id, p_amount, p_start_month, p_end_month)
      returning * into saved;
  else
    update public.qadr_budgets
      set category_id = p_category_id, amount = p_amount, start_month = p_start_month, end_month = p_end_month
      where id = p_id and household_owned and household_id = p_household_id
      returning * into saved;
    if not found then raise exception 'Household budget not found.' using errcode = 'P0002'; end if;
  end if;
  return saved;
end;
$$;
revoke execute on function public.qadr_list_owned_budgets(uuid),
  public.qadr_save_owned_budget(uuid, uuid, bigint, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_list_owned_budgets(uuid),
  public.qadr_save_owned_budget(uuid, uuid, bigint, text, text, uuid) to authenticated;

commit;
