-- Explicit assignment only: existing, unsplit expenses on genuinely owned
-- household accounts. Legacy writes/imports/retirement stay gated.
begin;
alter table public.qadr_owned_category_rollout
  add column expense_assignment_enabled boolean not null default false;

-- A row in this private table authorizes one exact UPDATE in the current
-- transaction. A user-set custom GUC cannot impersonate the definer RPC.
create table public.qadr_owned_category_assignment_context (
  xact xid8 not null,
  backend_pid integer not null,
  transaction_id uuid not null,
  household_id uuid not null,
  account_id uuid not null,
  category_id uuid,
  primary key (xact, backend_pid)
);
alter table public.qadr_owned_category_assignment_context enable row level security;
revoke all on public.qadr_owned_category_assignment_context from public, anon, authenticated, service_role;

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
  if tg_table_name = 'qadr_transactions' and tg_op = 'UPDATE' and (old_owned or new_owned) then
    if (oldrow->'account_id') is distinct from (newrow->'account_id')
      or (oldrow->'type') is distinct from (newrow->'type')
      or (oldrow->'share_household_id') is distinct from (newrow->'share_household_id') then
      raise exception 'Remove the household category before moving, converting or sharing this transaction.' using errcode = '23514';
    end if;
    select exists (
      select 1 from public.qadr_owned_category_assignment_context scope
      where scope.xact = pg_current_xact_id()
        and scope.backend_pid = pg_backend_pid()
        and scope.transaction_id = (newrow->>'id')::uuid
        and scope.account_id = (newrow->>'account_id')::uuid
        and scope.category_id is not distinct from (newrow->>'category_id')::uuid
    ) into permitted;
  end if;
  if (oldrow->field) is distinct from (newrow->field) and (old_owned or new_owned) and not permitted then
    raise exception 'Household category links need a compatible workflow.' using errcode = '23514';
  end if;
  if tg_table_name = 'qadr_transactions' and (oldrow->'splits') is distinct from (newrow->'splits')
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
drop trigger qadr_protect_owned_category_link on public.qadr_transactions;
create trigger qadr_protect_owned_category_link
  before insert or update of category_id, splits, account_id, type, share_household_id on public.qadr_transactions
  for each row execute function public.qadr_protect_owned_category_link('category_id');

-- Account maintenance must not implicitly turn owned-classified expenses into
-- personal data. A future retirement workflow can unlink deliberately first.
create function public.qadr_guard_account_owned_category_scope()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if (new.household_owned is distinct from old.household_owned or new.household_id is distinct from old.household_id)
    and exists (
      select 1 from public.qadr_transactions t
      join public.qadr_categories c on c.id = t.category_id and c.household_owned
      where t.account_id = old.id
    ) then
    raise exception 'Remove household category assignments before changing this account ownership.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger qadr_guard_account_owned_category_scope
  before update of household_id, household_owned on public.qadr_accounts
  for each row execute function public.qadr_guard_account_owned_category_scope();

create or replace function public.qadr_owned_category_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare rollout public.qadr_owned_category_rollout; editor boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  select r.* into rollout from public.qadr_owned_category_rollout r where r.singleton;
  editor := public.qadr_is_household_editor(p_household_id);
  return jsonb_build_object(
    'enabled', coalesce(rollout.enabled, false),
    'can_write', coalesce(rollout.enabled and editor, false),
    'can_assign_expenses', coalesce(rollout.enabled and rollout.expense_assignment_enabled and editor, false)
  );
end;
$$;

create function public.qadr_assign_owned_expense_category(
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
  perform 1 from public.qadr_owned_category_rollout
    where singleton and enabled and expense_assignment_enabled for share;
  if not found then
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
revoke execute on function public.qadr_guard_account_owned_category_scope(),
  public.qadr_assign_owned_expense_category(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.qadr_assign_owned_expense_category(uuid, uuid, uuid) to authenticated;

commit;
