-- Personal-card household expense attribution (default off, allowlist-gated).
--
-- Lets an active owner/editor of an allowlisted household attribute an unsplit
-- expense on their own personal account to a category owned by that household.
-- The charge stays on the personal account (no duplicate transaction, no money
-- moved), while qadr_tx_sync_household_expense projects only the explicitly
-- shared expense details (date, payee, shared amount, currency, household
-- category, optional paying account label) into qadr_household_expenses.
-- Household members never gain access to the personal card, balance, or other
-- personal transactions.
begin;

alter table public.qadr_owned_category_assignment_context
  alter column household_id drop not null,
  add column allow_share_change boolean not null default false,
  add column share_household_id uuid,
  add column allow_insert boolean not null default false;

create or replace function public.qadr_protect_owned_category_link()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  oldrow jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  newrow jsonb := to_jsonb(new);
  field text := tg_argv[0];
  old_owned boolean;
  new_owned boolean;
  permitted boolean := false;
begin
  select exists (select 1 from public.qadr_categories c where c.household_owned and c.id = (oldrow->>field)::uuid),
         exists (select 1 from public.qadr_categories c where c.household_owned and c.id = (newrow->>field)::uuid)
    into old_owned, new_owned;

  if tg_table_name = 'qadr_transactions' and tg_op = 'INSERT' and new_owned then
    select exists (
      select 1 from public.qadr_owned_category_assignment_context scope
      where scope.xact = pg_current_xact_id()
        and scope.backend_pid = pg_backend_pid()
        and scope.allow_insert
        and scope.transaction_id = (newrow->>'id')::uuid
        and scope.account_id = (newrow->>'account_id')::uuid
        and scope.category_id is not distinct from (newrow->>'category_id')::uuid
        and scope.share_household_id is not distinct from (newrow->>'share_household_id')::uuid
    ) into permitted;
  elsif tg_table_name = 'qadr_transactions' and tg_op = 'UPDATE' and (old_owned or new_owned) then
    if (oldrow->'account_id') is distinct from (newrow->'account_id')
      or (oldrow->'type') is distinct from (newrow->'type') then
      raise exception 'Remove the household category before moving, converting or sharing this transaction.' using errcode = '23514';
    end if;
    select exists (
      select 1 from public.qadr_owned_category_assignment_context scope
      where scope.xact = pg_current_xact_id()
        and scope.backend_pid = pg_backend_pid()
        and scope.transaction_id = (newrow->>'id')::uuid
        and scope.account_id = (newrow->>'account_id')::uuid
        and scope.category_id is not distinct from (newrow->>'category_id')::uuid
        and (
          not ((oldrow->'share_household_id') is distinct from (newrow->'share_household_id'))
          or (
            scope.allow_share_change
            and scope.share_household_id is not distinct from (newrow->>'share_household_id')::uuid
          )
        )
    ) into permitted;
    if (oldrow->'share_household_id') is distinct from (newrow->'share_household_id') and not permitted then
      raise exception 'Remove the household category before moving, converting or sharing this transaction.' using errcode = '23514';
    end if;
  end if;

  if (oldrow->field) is distinct from (newrow->field) and (old_owned or new_owned) and not permitted then
    raise exception 'Household category links need a compatible workflow.' using errcode = '23514';
  end if;

  if tg_table_name = 'qadr_transactions'
    and coalesce(oldrow->'splits', '[]'::jsonb) is distinct from coalesce(newrow->'splits', '[]'::jsonb)
    and (old_owned or new_owned or exists (
      select 1 from jsonb_array_elements(
        (case when jsonb_typeof(oldrow->'splits') = 'array' then oldrow->'splits' else '[]'::jsonb end)
        || (case when jsonb_typeof(newrow->'splits') = 'array' then newrow->'splits' else '[]'::jsonb end)
      ) s
      join public.qadr_categories c on c.id::text = s->>'category_id'
      where c.household_owned
    )) then
    raise exception 'Household category split links need a compatible workflow.' using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function public.qadr_owned_category_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare category_enabled boolean; editor boolean; assignment_enabled boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  category_enabled := public.qadr_owned_household_enabled(p_household_id, 'categories');
  editor := public.qadr_is_household_editor(p_household_id);
  assignment_enabled := editor and public.qadr_owned_household_enabled(p_household_id, 'expense_assignment');
  return jsonb_build_object(
    'enabled', category_enabled,
    'can_write', category_enabled and editor,
    'can_assign_expenses', assignment_enabled,
    'can_attribute_personal_expenses', assignment_enabled
  );
end;
$$;

-- Attribute, reclassify, or remove household attribution on an existing
-- unsplit expense on the caller's own personal account.
create function public.qadr_attribute_personal_expense(
  p_transaction_id uuid,
  p_household_id uuid default null,
  p_category_id uuid default null,
  p_share_amount bigint default null
)
returns public.qadr_transactions language plpgsql security definer set search_path to ''
as $$
declare
  uid uuid := public.qadr_uid();
  found_account public.qadr_accounts;
  transaction_row public.qadr_transactions;
  effective_share bigint;
  should_opt_out boolean := false;
begin
  -- Lock the personal source account before the transaction so concurrent
  -- sharing or ownership changes cannot invalidate attribution mid-flight.
  select a.* into found_account
    from public.qadr_accounts a
    join public.qadr_transactions t on t.account_id = a.id
    where t.id = p_transaction_id
      and a.user_id = uid
      and not a.household_owned
    for share of a;
  if not found then
    raise exception 'Personal expense not found.' using errcode = 'P0002';
  end if;

  select t.* into transaction_row
    from public.qadr_transactions t
    where t.id = p_transaction_id and t.account_id = found_account.id
    for update;
  if not found then
    raise exception 'Personal expense not found.' using errcode = 'P0002';
  end if;

  if transaction_row.type <> 'expense'
    or transaction_row.to_account_id is not null
    or transaction_row.splits is distinct from '[]'::jsonb then
    raise exception 'Only unsplit expenses on your personal accounts can use household attribution.' using errcode = '23514';
  end if;

  if p_household_id is not null then
    if found_account.household_id is not distinct from p_household_id then
      raise exception 'This account is already shared with that household.' using errcode = '23514';
    end if;

    perform 1 from public.qadr_household_members m
      where m.household_id = p_household_id
        and m.user_id = uid
        and m.status = 'active'
        and m.role in ('owner', 'editor')
      for share;
    if not found then
      raise exception 'Household editor role required.' using errcode = '42501';
    end if;

    if not public.qadr_lock_owned_household_enabled(p_household_id, 'expense_assignment') then
      raise exception 'Household category assignment is not enabled.' using errcode = '55000';
    end if;

    if p_category_id is null then
      raise exception 'Choose a category owned by this household.' using errcode = '42501';
    end if;
    perform 1 from public.qadr_categories c
      where c.id = p_category_id
        and c.household_owned
        and c.household_id = p_household_id
      for share;
    if not found then
      raise exception 'Choose a category owned by this household.' using errcode = '42501';
    end if;

    effective_share := coalesce(p_share_amount, transaction_row.amount);
    if effective_share is null or effective_share <= 0 or effective_share > transaction_row.amount then
      raise exception 'The shared part must be greater than zero and cannot exceed the expense.' using errcode = '23514';
    end if;

    insert into public.qadr_owned_category_assignment_context
      (xact, backend_pid, transaction_id, household_id, account_id, category_id, allow_share_change, share_household_id, allow_insert)
      values (pg_current_xact_id(), pg_backend_pid(), p_transaction_id, p_household_id, found_account.id, p_category_id, true, p_household_id, false);

    update public.qadr_transactions t
      set category_id = p_category_id,
          share_household_id = p_household_id,
          share_amount = effective_share,
          share_opt_out = false
      where t.id = p_transaction_id and t.account_id = found_account.id
      returning * into transaction_row;

    delete from public.qadr_owned_category_assignment_context
      where xact = pg_current_xact_id() and backend_pid = pg_backend_pid();

    return transaction_row;
  end if;

  -- Removing household attribution (reverting to personal workspace).
  if p_category_id is not null then
    perform 1 from public.qadr_categories c
      where c.id = p_category_id
        and not c.household_owned
        and (c.user_id = uid or public.qadr_is_household_member(c.household_id));
    if not found then
      raise exception 'Choose a personal category or leave uncategorized.' using errcode = '42501';
    end if;
    select exists (
      select 1 from public.qadr_categories c
      where c.id = p_category_id and c.share_mode = 'always' and c.user_id = uid
    ) into should_opt_out;
  end if;

  insert into public.qadr_owned_category_assignment_context
    (xact, backend_pid, transaction_id, household_id, account_id, category_id, allow_share_change, share_household_id, allow_insert)
    values (pg_current_xact_id(), pg_backend_pid(), p_transaction_id, null, found_account.id, p_category_id, true, null, false);

  update public.qadr_transactions t
    set category_id = p_category_id,
        share_household_id = null,
        share_amount = null,
        share_opt_out = should_opt_out
    where t.id = p_transaction_id and t.account_id = found_account.id
    returning * into transaction_row;

  delete from public.qadr_owned_category_assignment_context
    where xact = pg_current_xact_id() and backend_pid = pg_backend_pid();

  return transaction_row;
end;
$$;

-- Create a new unsplit personal-account expense attributed to a household-owned
-- category in a single atomic transaction.
create function public.qadr_create_personal_attributed_expense(
  p_household_id uuid,
  p_category_id uuid,
  p_account_id uuid,
  p_amount bigint,
  p_date date,
  p_payee text default '',
  p_notes text default '',
  p_share_amount bigint default null,
  p_tags jsonb default '[]'::jsonb,
  p_original_amount numeric default null,
  p_original_currency text default null,
  p_fx_rate numeric default null,
  p_fx_rate_date date default null,
  p_fx_source text default null,
  p_fx_status text default 'exact'
)
returns public.qadr_transactions language plpgsql security definer set search_path to ''
as $$
declare
  uid uuid := public.qadr_uid();
  found_account public.qadr_accounts;
  new_id uuid := gen_random_uuid();
  effective_share bigint;
  transaction_row public.qadr_transactions;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 100000000000 then
    raise exception 'Enter a valid expense amount.' using errcode = '23514';
  end if;
  if p_date is null then
    raise exception 'Choose a date.' using errcode = '23514';
  end if;
  if p_tags is not null and jsonb_typeof(p_tags) <> 'array' then
    raise exception 'Tags must be a list.' using errcode = '23514';
  end if;

  select a.* into found_account
    from public.qadr_accounts a
    where a.id = p_account_id
      and a.user_id = uid
      and not a.household_owned
    for share of a;
  if not found then
    raise exception 'Personal account not found.' using errcode = 'P0002';
  end if;
  if found_account.household_id is not distinct from p_household_id then
    raise exception 'This account is already shared with that household.' using errcode = '23514';
  end if;

  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id
      and m.user_id = uid
      and m.status = 'active'
      and m.role in ('owner', 'editor')
    for share;
  if not found then
    raise exception 'Household editor role required.' using errcode = '42501';
  end if;

  if not public.qadr_lock_owned_household_enabled(p_household_id, 'expense_assignment') then
    raise exception 'Household category assignment is not enabled.' using errcode = '55000';
  end if;

  if p_category_id is null then
    raise exception 'Choose a category owned by this household.' using errcode = '42501';
  end if;
  perform 1 from public.qadr_categories c
    where c.id = p_category_id
      and c.household_owned
      and c.household_id = p_household_id
    for share;
  if not found then
    raise exception 'Choose a category owned by this household.' using errcode = '42501';
  end if;

  effective_share := coalesce(p_share_amount, p_amount);
  if effective_share is null or effective_share <= 0 or effective_share > p_amount then
    raise exception 'The shared part must be greater than zero and cannot exceed the expense.' using errcode = '23514';
  end if;

  insert into public.qadr_owned_category_assignment_context
    (xact, backend_pid, transaction_id, household_id, account_id, category_id, allow_share_change, share_household_id, allow_insert)
    values (pg_current_xact_id(), pg_backend_pid(), new_id, p_household_id, found_account.id, p_category_id, true, p_household_id, true);

  insert into public.qadr_transactions (
    id, user_id, type, amount, account_id, to_account_id, category_id, date,
    payee, notes, tags, splits,
    original_amount, original_currency, fx_rate, fx_rate_date, fx_source, fx_status,
    share_household_id, share_amount, share_opt_out
  ) values (
    new_id, uid, 'expense', p_amount, found_account.id, null, p_category_id, p_date,
    coalesce(btrim(p_payee), ''), coalesce(btrim(p_notes), ''), coalesce(p_tags, '[]'::jsonb), '[]'::jsonb,
    p_original_amount, p_original_currency, p_fx_rate, p_fx_rate_date, p_fx_source, coalesce(p_fx_status, 'exact'),
    p_household_id, effective_share, false
  )
  returning * into transaction_row;

  delete from public.qadr_owned_category_assignment_context
    where xact = pg_current_xact_id() and backend_pid = pg_backend_pid();

  return transaction_row;
end;
$$;

-- Refuse legacy portable JSON round-trips whenever any active membership OR
-- any personal transaction still references a household-owned category.
create or replace function public.qadr_can_roundtrip_portable_backup()
returns boolean language sql stable security definer set search_path to ''
as $$
  select auth.uid() is not null
    and not exists (
      select 1 from public.qadr_household_members m
      where m.user_id = auth.uid() and m.status = 'active'
        and (
          public.qadr_owned_household_enabled(m.household_id, 'categories')
          or exists (select 1 from public.qadr_categories c where c.household_owned and c.household_id = m.household_id)
          or exists (select 1 from public.qadr_budgets b where b.household_owned and b.household_id = m.household_id)
        )
    )
    and not exists (
      select 1 from public.qadr_transactions t
      join public.qadr_categories c on c.id = t.category_id and c.household_owned
      where t.user_id = auth.uid()
    );
$$;

revoke execute on function
  public.qadr_attribute_personal_expense(uuid, uuid, uuid, bigint),
  public.qadr_create_personal_attributed_expense(uuid, uuid, uuid, bigint, date, text, text, bigint, jsonb, numeric, text, numeric, date, text, text)
  from public, anon, authenticated, service_role;

grant execute on function
  public.qadr_attribute_personal_expense(uuid, uuid, uuid, bigint),
  public.qadr_create_personal_attributed_expense(uuid, uuid, uuid, bigint, date, text, text, bigint, jsonb, numeric, text, numeric, date, text, text)
  to authenticated;

commit;
