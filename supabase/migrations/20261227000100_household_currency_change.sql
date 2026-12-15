-- Household owners can change the household's currency.
-- Shared expenses and settle-ups keep the currency they were recorded in, and
-- balances already convert them to the household's currency. Budgets the
-- household owns are converted at the rate the owner saw and confirmed; with
-- no rate, a household that owns budgets keeps its currency.
begin;

-- The owned-budget guard lets one household through when this function
-- changes its currency in the same transaction.
create or replace function public.qadr_guard_owned_budget_house_currency()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if new.currency is distinct from old.currency
    and not public.qadr_consume_workspace_move('household_currency', old.id, null, old.id, true)
    and exists (
      select 1 from public.qadr_budgets b where b.household_owned and b.household_id = old.id
    )
  then
    raise exception 'Cannot change a household currency while its owned budgets exist.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.qadr_set_household_currency(
  p_household_id uuid, p_from text, p_to text, p_rate numeric default null
)
returns public.qadr_households language plpgsql security definer set search_path to ''
as $$
declare
  h public.qadr_households;
  from_code text := upper(btrim(coalesce(p_from, '')));
  to_code text := upper(btrim(coalesce(p_to, '')));
  factor numeric;
  too_big boolean;
begin
  if not public.qadr_is_household_owner(p_household_id) then
    raise exception 'Only household owners can change its currency.' using errcode = '42501';
  end if;
  if to_code !~ '^[A-Z]{3}$' then
    raise exception 'Pick a currency for the household.' using errcode = '22023';
  end if;
  select * into h from public.qadr_households x where x.id = p_household_id for update;
  if not found then
    raise exception 'Household not found.' using errcode = 'P0002';
  end if;
  -- The owner confirmed a change from the currency they saw.
  if h.currency is distinct from from_code then
    raise exception 'The household currency changed. Reload and try again.' using errcode = '23514';
  end if;
  if to_code = h.currency then
    return h;
  end if;

  if exists (select 1 from public.qadr_budgets b where b.household_owned and b.household_id = h.id) then
    if p_rate is null or p_rate <= 0 then
      raise exception 'No exchange rate is available to convert this household''s budgets. Try again later.' using errcode = '22023';
    end if;
    -- Budgets are in minor units, so allow for currencies with 0, 2 or 3 decimals.
    factor := p_rate * power(10::numeric,
      public.qadr_currency_exponent(to_code) - public.qadr_currency_exponent(h.currency));
    select bool_or(round(b.amount * factor) > 100000000000) into too_big
      from public.qadr_budgets b where b.household_owned and b.household_id = h.id;
    if too_big then
      raise exception 'A budget would be too large in %. Lower it first.', to_code using errcode = '22003';
    end if;
    update public.qadr_budgets b set amount = round(b.amount * factor)::bigint
     where b.household_owned and b.household_id = h.id;
    insert into qadr_workspace_moves.permits values
      (txid_current(), 'household_currency', h.id, null, h.id, true);
  end if;

  update public.qadr_households x set currency = to_code where x.id = h.id returning * into h;
  -- Drop an unused permit so it can't outlive this change.
  perform public.qadr_consume_workspace_move('household_currency', h.id, null, h.id, true);
  return h;
end;
$$;

revoke all on function public.qadr_set_household_currency(uuid, text, text, numeric) from public, anon, authenticated, service_role;
grant execute on function public.qadr_set_household_currency(uuid, text, text, numeric) to authenticated;
revoke all on function public.qadr_guard_owned_budget_house_currency() from public, anon, authenticated, service_role;

commit;
