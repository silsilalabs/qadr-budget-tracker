-- Rules can point at a household-owned category (2026-12-24).
--
-- Lets "Always put Noon in Home · Food" be saved as a rule. Only the rule's owner
-- uses it, and only for expenses on their own personal accounts: the app saves the
-- expense as personal first, then calls qadr_attribute_personal_expense, which keeps
-- all of its existing checks. A rule can link to a household category only while its
-- owner can attribute personal expenses to that household. Safe to re-run.
begin;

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

  -- A member's own rule may send their personal expenses to a household category, as long as they can
  -- attribute personal expenses there. The rule only stores the link; each expense still goes through
  -- qadr_attribute_personal_expense when it is saved. Clearing such a link is always allowed.
  if tg_table_name = 'qadr_rules' and (old_owned or new_owned) then
    permitted := not new_owned or exists (
      select 1 from public.qadr_categories c
      where c.id = (newrow->>field)::uuid
        and c.household_owned
        and public.qadr_is_household_editor(c.household_id)
        and public.qadr_owned_household_enabled(c.household_id, 'expense_assignment')
    );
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

commit;
