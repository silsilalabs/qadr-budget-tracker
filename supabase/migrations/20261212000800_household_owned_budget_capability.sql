-- The client needs role/gate/currency in one capability response. Remains off.
begin;

create function public.qadr_owned_budget_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare enabled boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  select r.enabled and r.budget_enabled into enabled
    from public.qadr_owned_category_rollout r where r.singleton;
  return (select jsonb_build_object(
    'enabled', coalesce(enabled, false),
    'can_write', coalesce(enabled, false) and public.qadr_is_household_editor(p_household_id),
    'currency', coalesce(h.currency, 'AED')
  ) from public.qadr_households h where h.id = p_household_id);
end;
$$;

create function public.qadr_guard_owned_budget_house_currency()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if new.currency is distinct from old.currency and exists (
    select 1 from public.qadr_budgets b where b.household_owned and b.household_id = old.id
  ) then
    raise exception 'Cannot change a household currency while its owned budgets exist.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger qadr_guard_owned_budget_house_currency before update of currency on public.qadr_households
  for each row execute function public.qadr_guard_owned_budget_house_currency();

-- Acquire a household row lock for every owned write, even internal writers.
-- This serializes the first budget with a simultaneous currency change.
create function public.qadr_lock_owned_budget_house_currency()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if new.household_owned then
    perform 1 from public.qadr_households h where h.id = new.household_id for share;
  end if;
  return new;
end;
$$;
create trigger qadr_lock_owned_budget_house_currency before insert or update on public.qadr_budgets
  for each row execute function public.qadr_lock_owned_budget_house_currency();

-- The UI commits amount with the currency it showed, not silently with a
-- different currency if another editor changed it before the first budget.
create function public.qadr_save_owned_budget_in_currency(
  p_household_id uuid, p_category_id uuid, p_amount bigint, p_currency text,
  p_start_month text, p_end_month text default null, p_id uuid default null
)
returns public.qadr_budgets language plpgsql security definer set search_path to ''
as $$
declare effective_currency text;
begin
  if not public.qadr_is_household_editor(p_household_id) then
    raise exception 'Household editor role required.' using errcode = '42501';
  end if;
  select coalesce(h.currency,'AED') into effective_currency
    from public.qadr_households h where h.id = p_household_id for share;
  if not found or p_currency is distinct from effective_currency then
    raise exception 'Household currency changed. Reload the budget before saving.' using errcode = '23514';
  end if;
  return public.qadr_save_owned_budget(p_household_id, p_category_id, p_amount, p_start_month, p_end_month, p_id);
end;
$$;
revoke execute on function public.qadr_owned_budget_capability(uuid),
  public.qadr_guard_owned_budget_house_currency(), public.qadr_lock_owned_budget_house_currency(),
  public.qadr_save_owned_budget_in_currency(uuid, uuid, bigint, text, text, text, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_owned_budget_capability(uuid),
  public.qadr_save_owned_budget_in_currency(uuid, uuid, bigint, text, text, text, uuid) to authenticated;
commit;
