-- Household-owned budgets get the same row actions as personal ones: delete
-- and manual order. Owned rows are hidden from table writes by the
-- legacy_budget_rows_only policy, so both go through scoped definer RPCs
-- that check the caller is an active owner or editor of that household.
-- Safe to re-run.
begin;

create or replace function public.qadr_delete_owned_budget(p_household_id uuid, p_id uuid)
returns void language plpgsql security definer set search_path to ''
as $$
begin
  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner', 'editor')
    for share;
  if not found then raise exception 'Household editor role required.' using errcode = '42501'; end if;
  if not public.qadr_lock_owned_household_enabled(p_household_id, 'budgets') then
    raise exception 'Household-owned budgets are not enabled.' using errcode = '55000';
  end if;
  delete from public.qadr_budgets b
    where b.id = p_id and b.household_owned and b.household_id = p_household_id;
  if not found then raise exception 'Household budget not found.' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.qadr_order_owned_budgets(
  p_household_id uuid, p_ids uuid[], p_orders double precision[]
)
returns void language plpgsql security definer set search_path to ''
as $$
declare wanted integer; changed integer;
begin
  perform 1 from public.qadr_household_members m
    where m.household_id = p_household_id and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner', 'editor')
    for share;
  if not found then raise exception 'Household editor role required.' using errcode = '42501'; end if;
  if not public.qadr_lock_owned_household_enabled(p_household_id, 'budgets') then
    raise exception 'Household-owned budgets are not enabled.' using errcode = '55000';
  end if;
  if p_ids is null or p_orders is null or cardinality(p_ids) <> cardinality(p_orders)
     or cardinality(p_ids) > 1000 then
    raise exception 'Send one position for each budget.' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_orders) o(v)
             where v is null or v = 'NaN'::float8 or v in ('Infinity'::float8, '-Infinity'::float8)) then
    raise exception 'Choose a valid position.' using errcode = '22023';
  end if;
  select count(distinct i) into wanted from unnest(p_ids) u(i);
  if wanted <> cardinality(p_ids) then
    raise exception 'Each budget can only move once.' using errcode = '22023';
  end if;
  update public.qadr_budgets b set sort_order = u.v
    from unnest(p_ids, p_orders) u(i, v)
    where b.id = u.i and b.household_owned and b.household_id = p_household_id;
  get diagnostics changed = row_count;
  if changed <> wanted then raise exception 'Household budget not found.' using errcode = 'P0002'; end if;
end;
$$;

revoke execute on function public.qadr_delete_owned_budget(uuid, uuid),
  public.qadr_order_owned_budgets(uuid, uuid[], double precision[])
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_delete_owned_budget(uuid, uuid),
  public.qadr_order_owned_budgets(uuid, uuid[], double precision[]) to authenticated;

commit;
