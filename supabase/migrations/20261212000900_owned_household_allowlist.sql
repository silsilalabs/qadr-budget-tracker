-- Emergency switches stay global, but they cannot activate any household.
-- No row is pre-approved or inferred from historical feature flags.
begin;

create table public.qadr_owned_household_allowlist (
  household_id uuid primary key references public.qadr_households(id) on delete cascade,
  verified_clients_at timestamptz not null,
  verified_backups_at timestamptz not null,
  expense_assignment_allowed boolean not null default false,
  budgets_allowed boolean not null default false
);
alter table public.qadr_owned_household_allowlist enable row level security;
revoke all on public.qadr_owned_household_allowlist from public, anon, authenticated, service_role;

create function public.qadr_owned_household_enabled(p_household_id uuid, p_feature text)
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (
    select 1 from public.qadr_owned_category_rollout r
    join public.qadr_owned_household_allowlist h on h.household_id = p_household_id
    where r.singleton and r.enabled and (
      p_feature = 'categories'
      or (p_feature = 'expense_assignment' and r.expense_assignment_enabled and h.expense_assignment_allowed)
      or (p_feature = 'budgets' and r.budget_enabled and h.budgets_allowed)
    )
  );
$$;

-- Scoped writers lock both authorization rows for the life of the request,
-- so disabling a pilot or a switch cannot race an already validated write.
create function public.qadr_lock_owned_household_enabled(p_household_id uuid, p_feature text)
returns boolean language plpgsql security definer set search_path to ''
as $$
begin
  perform 1 from public.qadr_owned_category_rollout r
  join public.qadr_owned_household_allowlist h on h.household_id = p_household_id
  where r.singleton and r.enabled and (
    p_feature = 'categories'
    or (p_feature = 'expense_assignment' and r.expense_assignment_enabled and h.expense_assignment_allowed)
    or (p_feature = 'budgets' and r.budget_enabled and h.budgets_allowed)
  )
  for share of r, h;
  return found;
end;
$$;
revoke execute on function public.qadr_owned_household_enabled(uuid, text),
  public.qadr_lock_owned_household_enabled(uuid, text)
  from public, anon, authenticated, service_role;


create or replace function public.qadr_owned_category_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare category_enabled boolean; editor boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  category_enabled := public.qadr_owned_household_enabled(p_household_id, 'categories');
  editor := public.qadr_is_household_editor(p_household_id);
  return jsonb_build_object(
    'enabled', category_enabled,
    'can_write', category_enabled and editor,
    'can_assign_expenses', editor and public.qadr_owned_household_enabled(p_household_id, 'expense_assignment')
  );
end;
$$;

create or replace function public.qadr_save_owned_category(
  p_household_id uuid, p_name text, p_id uuid default null
)
returns public.qadr_categories language plpgsql security definer set search_path to ''
as $$
declare result public.qadr_categories;
begin
  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner', 'editor')
    for share;
  if not found then raise exception 'Household editor role required.' using errcode = '42501'; end if;
  if not public.qadr_lock_owned_household_enabled(p_household_id, 'categories') then
    raise exception 'Household-owned categories are not enabled.' using errcode = '55000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Enter a category name up to 80 characters.' using errcode = '23514';
  end if;
  if p_id is null then
    insert into public.qadr_categories (name, user_id, household_id, household_owned)
      values (normalize(btrim(p_name), NFC), null, p_household_id, true)
      returning * into result;
  else
    update public.qadr_categories set name = normalize(btrim(p_name), NFC)
      where id = p_id and household_owned and household_id = p_household_id
      returning * into result;
    if not found then raise exception 'Household category not found.' using errcode = 'P0002'; end if;
  end if;
  return result;
end;
$$;

create or replace function public.qadr_assign_owned_expense_category(
  p_household_id uuid, p_transaction_id uuid, p_category_id uuid default null
)
returns public.qadr_transactions language plpgsql security definer set search_path to ''
as $$
declare found_account uuid; transaction_row public.qadr_transactions;
begin
  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner', 'editor')
    for share;
  if not found then raise exception 'Household editor role required.' using errcode = '42501'; end if;
  if not public.qadr_lock_owned_household_enabled(p_household_id, 'expense_assignment') then
    raise exception 'Household category assignment is not enabled.' using errcode = '55000';
  end if;

  -- Lock account before the transaction so concurrent account ownership
  -- changes or deletion cannot invalidate the assignment after validation.
  select a.id into found_account
    from public.qadr_accounts a join public.qadr_transactions t on t.account_id = a.id
    where t.id = p_transaction_id and a.household_owned and a.household_id = p_household_id
    for share of a;
  if not found then raise exception 'Household expense not found.' using errcode = 'P0002'; end if;
  select t.* into transaction_row from public.qadr_transactions t
    where t.id = p_transaction_id and t.account_id = found_account
    for update;
  if not found then raise exception 'Household expense not found.' using errcode = 'P0002'; end if;

  if transaction_row.type <> 'expense' or transaction_row.to_account_id is not null
    or transaction_row.share_household_id is not null
    or transaction_row.splits is distinct from '[]'::jsonb then
    raise exception 'Only unsplit, unshared household expenses can use this assignment.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.qadr_categories c where c.id = transaction_row.category_id
      and c.household_owned and c.household_id is distinct from p_household_id
  ) then
    raise exception 'This expense has an owned category from a different household.' using errcode = '42501';
  end if;
  if p_category_id is not null then
    perform 1 from public.qadr_categories c
      where c.id = p_category_id and c.household_owned and c.household_id = p_household_id
      for share;
    if not found then raise exception 'Choose a category owned by this household.' using errcode = '42501'; end if;
  elsif not exists (
    select 1 from public.qadr_categories c
    where c.id = transaction_row.category_id and c.household_owned and c.household_id = p_household_id
  ) then
    raise exception 'This expense has no owned category in this household.' using errcode = '23514';
  end if;

  insert into public.qadr_owned_category_assignment_context
    (xact, backend_pid, transaction_id, household_id, account_id, category_id)
    values (pg_current_xact_id(), pg_backend_pid(), p_transaction_id, p_household_id, found_account, p_category_id);
  update public.qadr_transactions t set category_id = p_category_id
    where t.id = p_transaction_id and t.account_id = found_account
    returning * into transaction_row;
  delete from public.qadr_owned_category_assignment_context
    where xact = pg_current_xact_id() and backend_pid = pg_backend_pid();
  return transaction_row;
end;
$$;

create or replace function public.qadr_owned_budget_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare enabled boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  enabled := public.qadr_owned_household_enabled(p_household_id, 'budgets');
  return (select jsonb_build_object(
    'enabled', coalesce(enabled, false),
    'can_write', coalesce(enabled, false) and public.qadr_is_household_editor(p_household_id),
    'currency', coalesce(h.currency, 'AED')
  ) from public.qadr_households h where h.id = p_household_id);
end;
$$;

create or replace function public.qadr_save_owned_budget(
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
  if not public.qadr_lock_owned_household_enabled(p_household_id, 'budgets') then raise exception 'Household-owned budgets are not enabled.' using errcode = '55000'; end if;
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

create or replace function public.qadr_can_roundtrip_portable_backup()
returns boolean language sql stable security definer set search_path to ''
as $$
  select auth.uid() is not null and not exists (
    select 1 from public.qadr_household_members m
    where m.user_id = auth.uid() and m.status = 'active'
      and (
        public.qadr_owned_household_enabled(m.household_id, 'categories')
        or exists (select 1 from public.qadr_categories c where c.household_owned and c.household_id = m.household_id)
        or exists (select 1 from public.qadr_budgets b where b.household_owned and b.household_id = m.household_id)
      )
  );
$$;

-- The list RPCs remain membership-scoped, and intentionally keep previously
-- created rows readable after an opt-out. Existing legacy table RLS still
-- hides them; leaving the household immediately removes owned-list access.
comment on function public.qadr_list_owned_categories(uuid) is
  'Active membership only; retained owned rows stay readable after deactivation.';
comment on function public.qadr_list_owned_budgets(uuid) is
  'Active membership only; retained owned rows stay readable after deactivation.';

commit;
