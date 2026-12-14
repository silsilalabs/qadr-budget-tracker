-- Fix 10: choose who shares each expense.
--
-- Every shared expense used to be split between all of the household's
-- members. With the per-expense parts from 20261218000100 in place, the
-- person who paid (or a household owner) can now say that an expense was
-- shared by only some members, or give each person a fixed amount:
--
--   qadr_household_set_expense_shares(expense_id, people, amounts)
--     people  uuid[]: split between just these people, by the household's
--             weights among them (equally when none are set).
--     amounts jsonb {user id: minor units}: fixed parts that must add up to
--             the expense exactly.
--     neither: back to the household's usual split between today's members.
--
-- Each person must be an active member or the expense's payer. Editing the
-- expense amount later rescales the same people's parts, as before.
-- Safe to re-run.
begin;

create or replace function public.qadr_household_set_expense_shares(
  p_expense_id uuid, p_people uuid[] default null, p_amounts jsonb default null)
 returns setof public.qadr_household_expense_shares
 language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  e public.qadr_household_expenses;
  h public.qadr_households;
  chosen uuid[];
  stranger uuid;
  total numeric;
begin
  if uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into e from public.qadr_household_expenses x where x.id = p_expense_id for update;
  if not found or not public.qadr_is_household_member(e.household_id) then
    raise exception 'Shared expense not found.' using errcode = 'P0002';
  end if;
  if not public.qadr_is_household_editor(e.household_id) then
    raise exception 'Only owners and editors can change how an expense is shared.' using errcode = '42501';
  end if;
  if e.paid_by is distinct from uid and not public.qadr_is_household_owner(e.household_id) then
    raise exception 'Only the person who paid, or a household owner, can change who shares this expense.' using errcode = '42501';
  end if;
  if e.status <> 'open' then
    raise exception 'This expense is no longer shared.' using errcode = '22023';
  end if;
  if p_people is not null and p_amounts is not null then
    raise exception 'Choose people or amounts, not both.' using errcode = '22023';
  end if;

  if p_people is null and p_amounts is null then
    perform public.qadr_household_snapshot_shares(e.id);
  else
    if p_amounts is not null then
      if jsonb_typeof(p_amounts) <> 'object' or exists (
        select 1 from jsonb_each(p_amounts) a
         where a.key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            or jsonb_typeof(a.value) <> 'number' or (a.value #>> '{}')::numeric < 0
            or (a.value #>> '{}')::numeric <> trunc((a.value #>> '{}')::numeric)) then
        raise exception 'Give each person a whole amount of zero or more.' using errcode = '22023';
      end if;
      select coalesce(sum((a.value #>> '{}')::numeric), 0) into total from jsonb_each(p_amounts) a;
      if total <> e.amount then
        raise exception 'The amounts add up to %, not the expense''s %.', total, e.amount using errcode = '22023';
      end if;
      select array_agg(distinct a.key::uuid) into chosen
        from jsonb_each(p_amounts) a where (a.value #>> '{}')::numeric > 0;
    else
      select array_agg(distinct p) into chosen from unnest(p_people) p where p is not null;
    end if;
    if chosen is null or cardinality(chosen) = 0 then
      raise exception 'Choose at least one person to share this expense.' using errcode = '22023';
    end if;
    select p into stranger from unnest(chosen) p
     where p is distinct from e.paid_by and not exists (
       select 1 from public.qadr_household_members m
        where m.household_id = e.household_id and m.user_id = p and m.status = 'active')
     limit 1;
    if stranger is not null then
      raise exception 'Everyone sharing an expense must be in the household.' using errcode = '22023';
    end if;
    if p_amounts is not null then
      perform public.qadr_household_snapshot_shares(e.id, chosen, p_amounts);
    else
      select * into h from public.qadr_households x where x.id = e.household_id;
      perform public.qadr_household_snapshot_shares(e.id, chosen, coalesce(h.split, '{}'::jsonb));
    end if;
  end if;
  return query select * from public.qadr_household_expense_shares s where s.expense_id = e.id order by s.user_id;
end $function$;

revoke execute on function public.qadr_household_set_expense_shares(uuid, uuid[], jsonb) from public, anon;
grant execute on function public.qadr_household_set_expense_shares(uuid, uuid[], jsonb) to authenticated;

commit;
