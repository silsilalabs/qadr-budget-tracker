-- Fix 12: replace the table-wide SHARE ROW EXCLUSIVE locks taken by
-- qadr_apply_category_batch and qadr_move_workspace_budget with row locks.
-- The old locks blocked every write to transactions, budgets, rules and the
-- other category-linked tables for all users while one person renamed or
-- moved a category. Safe to re-run.
begin;

-- Every write that adds or changes a category reference locks the referenced
-- category row FOR KEY SHARE before the other triggers read it. A category
-- move holds FOR UPDATE on that row, so the write waits for the move to
-- finish and the ownership guards then see the category where it now lives.
-- The foreign keys already take this lock, but only after the BEFORE
-- triggers have run, and qadr_transactions.splits has no foreign key at all.
create or replace function public.qadr_lock_category_refs()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  oldrow jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  newrow jsonb := to_jsonb(new);
  field text := tg_argv[0];
  ids uuid[] := '{}';
begin
  if (newrow->>field) is not null and (oldrow->>field) is distinct from (newrow->>field) then
    ids := array_append(ids, (newrow->>field)::uuid);
  end if;
  if tg_table_name = 'qadr_transactions' and jsonb_typeof(newrow->'splits') = 'array'
     and (oldrow->'splits') is distinct from (newrow->'splits') then
    select ids || coalesce(array_agg(distinct (s->>'category_id')::uuid), '{}') into ids
    from jsonb_array_elements(newrow->'splits') s
    where jsonb_typeof(s) = 'object'
      and s->>'category_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  end if;
  if cardinality(ids) > 0 then
    perform 1 from public.qadr_categories c where c.id = any(ids) order by c.id for key share;
  end if;
  return new;
end;
$$;
revoke all on function public.qadr_lock_category_refs() from public, anon, authenticated, service_role;

drop trigger if exists qadr_aa_lock_category_refs on public.qadr_transactions;
create trigger qadr_aa_lock_category_refs before insert or update of category_id, splits on public.qadr_transactions
  for each row execute function public.qadr_lock_category_refs('category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_recurring;
create trigger qadr_aa_lock_category_refs before insert or update of category_id on public.qadr_recurring
  for each row execute function public.qadr_lock_category_refs('category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_budgets;
create trigger qadr_aa_lock_category_refs before insert or update of category_id on public.qadr_budgets
  for each row execute function public.qadr_lock_category_refs('category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_rules;
create trigger qadr_aa_lock_category_refs before insert or update of set_category_id on public.qadr_rules
  for each row execute function public.qadr_lock_category_refs('set_category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_captured_alerts;
create trigger qadr_aa_lock_category_refs before insert or update of suggested_category_id on public.qadr_captured_alerts
  for each row execute function public.qadr_lock_category_refs('suggested_category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_ml_examples;
create trigger qadr_aa_lock_category_refs before insert or update of category_id on public.qadr_ml_examples
  for each row execute function public.qadr_lock_category_refs('category_id');
drop trigger if exists qadr_aa_lock_category_refs on public.qadr_household_expenses;
create trigger qadr_aa_lock_category_refs before insert or update of category_id on public.qadr_household_expenses
  for each row execute function public.qadr_lock_category_refs('category_id');

create or replace function public.qadr_apply_category_batch(
  p_items jsonb, p_move boolean default false, p_destination uuid default null
) returns uuid[] language plpgsql security definer set search_path to '' set lock_timeout to '3s' as $$
declare
  uid uuid := public.qadr_uid();
  item jsonb;
  c public.qadr_categories;
  ids uuid[] := '{}';
  next_name text;
  move_to_user uuid;
  changing_name boolean;
  will_move boolean;
  final_home uuid;
  final_owned boolean;
  scope_key text;
  locked_scopes text[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 100 or p_move is null then
    raise exception 'Select between 1 and 100 categories.' using errcode = '22023';
  end if;
  -- Row locks instead of table locks. Each category row is locked FOR UPDATE
  -- below, and every write that points at a category takes FOR KEY SHARE on
  -- it first (qadr_aa_lock_category_refs), so a move and a new reference to
  -- the same category wait for each other while writes to other categories
  -- carry on. Name checks are serialized per workspace with advisory locks,
  -- taken in a fixed order so two batches cannot deadlock.
  for scope_key in
    select distinct case
      when p_move then coalesce('household:' || p_destination::text, 'user:' || uid::text)
      when x.household_owned then 'household:' || x.household_id::text
      else 'user:' || uid::text end
    from jsonb_array_elements(p_items) e
    join public.qadr_categories x on x.id::text = e.value->>'id'
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('qadr.category_names:' || scope_key, 0));
    locked_scopes := array_append(locked_scopes, scope_key);
  end loop;
  for item in select value from jsonb_array_elements(p_items) order by value->>'id' loop
    if jsonb_typeof(item) <> 'object'
       or exists (select 1 from jsonb_object_keys(item) as k where k not in ('id','name','description','color')) then
      raise exception 'Invalid category edit.' using errcode = '22023';
    end if;
    select * into c from public.qadr_categories x where x.id = (item->>'id')::uuid for update;
    if not found or (not c.household_owned and c.user_id is distinct from uid) then
      raise exception 'Category is unavailable or belongs to another workspace.' using errcode = '42501';
    end if;
    if c.id = any(ids) then raise exception 'Select each category only once.' using errcode = '22023'; end if;
    ids := array_append(ids, c.id);
    will_move := p_move and (c.household_id is distinct from p_destination
      or c.household_owned is distinct from (p_destination is not null));
    if c.household_owned then
      perform public.qadr_lock_workspace_move_role(c.household_id, 'categories', will_move);
    end if;
    final_home := case when p_move then p_destination else c.household_id end;
    final_owned := case when p_move then p_destination is not null else c.household_owned end;
    move_to_user := case when final_owned then null else uid end;
    if not (coalesce('household:' || case when final_owned then final_home::text end, 'user:' || uid::text)
            = any(locked_scopes)) then
      raise exception 'Categories changed while saving. Try again.' using errcode = '40001';
    end if;
    if will_move then
      perform public.qadr_lock_workspace_move_role(final_home, 'categories', false);
      if c.share_mode <> 'never' or c.share_household_id is not null
        or exists (select 1 from public.qadr_transactions t where t.category_id = c.id or
          exists (select 1 from jsonb_array_elements(case when jsonb_typeof(t.splits) = 'array' then t.splits else '[]'::jsonb end) s
                    where s->>'category_id' = c.id::text))
        or exists (select 1 from public.qadr_household_expenses s where s.category_id = c.id)
        or exists (select 1 from public.qadr_budgets b where b.category_id = c.id)
        or exists (select 1 from public.qadr_captured_alerts a where a.suggested_category_id = c.id)
        or exists (select 1 from public.qadr_ml_examples e where e.category_id = c.id)
        or exists (select 1 from public.qadr_recurring r where r.category_id = c.id)
        or exists (select 1 from public.qadr_rules r where r.set_category_id = c.id) then
        raise exception 'Category "%" is in use. Reassign its linked entries or use a new category in the destination. No items were changed.', c.name using errcode = '23514';
      end if;
      insert into qadr_workspace_moves.permits values
        (txid_current(), 'category', c.id, move_to_user, final_home, final_owned);
    end if;
    if (item ? 'name' and jsonb_typeof(item->'name') <> 'string')
      or (item ? 'description' and (jsonb_typeof(item->'description') <> 'string' or length(item->>'description') > 500))
      or (item ? 'color' and (jsonb_typeof(item->'color') <> 'string' or item->>'color' !~ '^#[0-9a-fA-F]{6}$')) then
      raise exception 'Check the category name, description and color.' using errcode = '22023';
    end if;
    next_name := case when item ? 'name' or will_move
      then normalize(btrim(coalesce(item->>'name', c.name)), NFC) else c.name end;
    changing_name := next_name is distinct from c.name;
    if (changing_name or will_move) and (length(next_name) not between 1 and 80 or exists (
      select 1 from public.qadr_categories x where x.id <> c.id and
        x.household_owned = final_owned and x.household_id is not distinct from final_home
        and x.user_id is not distinct from move_to_user
        and lower(normalize(btrim(x.name), NFC)) = lower(next_name)
    )) then
      raise exception 'Choose a non-empty, unique name for "%" in that workspace.', c.name using errcode = '23505';
    end if;
    if will_move then
      update public.qadr_categories x set user_id = move_to_user, household_id = final_home,
        household_owned = final_owned, name = next_name,
        description = coalesce(item->>'description', c.description), color = coalesce(item->>'color', c.color)
      where x.id = c.id;
    else
      update public.qadr_categories x set name = next_name,
        description = coalesce(item->>'description', c.description), color = coalesce(item->>'color', c.color)
      where x.id = c.id;
    end if;
  end loop;
  return ids;
end;
$$;

create or replace function public.qadr_move_workspace_budget(
  p_id uuid, p_destination uuid, p_category uuid
) returns uuid language plpgsql security definer set search_path to '' set lock_timeout to '3s' as $$
declare
  uid uuid := public.qadr_uid();
  b public.qadr_budgets;
  c public.qadr_categories;
  personal_currency text;
  source_currency text;
  destination_currency text;
  next_user uuid := case when p_destination is null then uid else null end;
begin
  -- Row locks only: the budget FOR UPDATE, the destination category FOR SHARE
  -- (so it cannot move meanwhile), and the gist exclusion constraint on
  -- qadr_budgets still rejects any overlap a concurrent insert creates.
  select * into b from public.qadr_budgets x where x.id = p_id for update;
  if not found or (not b.household_owned and b.user_id is distinct from uid) then
    raise exception 'Budget is unavailable or belongs to another workspace.' using errcode = '42501';
  end if;
  if b.household_owned then
    perform public.qadr_lock_workspace_move_role(b.household_id, 'budgets', true);
  end if;
  perform public.qadr_lock_workspace_move_role(p_destination, 'budgets', false);
  select * into c from public.qadr_categories x where x.id = p_category for share;
  if not found or c.household_owned is distinct from (p_destination is not null)
     or c.household_id is distinct from p_destination or c.user_id is distinct from next_user then
    raise exception 'Choose a category that belongs to the destination workspace.' using errcode = '42501';
  end if;
  select coalesce((select s.reporting_currency from public.qadr_user_settings s where s.user_id = uid for share), 'AED') into personal_currency;
  source_currency := personal_currency;
  destination_currency := personal_currency;
  if b.household_owned then
    select coalesce(h.currency, 'AED') into source_currency from public.qadr_households h where h.id = b.household_id for share;
  end if;
  if p_destination is not null then
    select coalesce(h.currency, 'AED') into destination_currency from public.qadr_households h where h.id = p_destination for share;
  end if;
  if source_currency is distinct from destination_currency then
    raise exception 'Budget currencies differ. Create a new budget in the destination currency.' using errcode = '23514';
  end if;
  if b.start_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or b.start_month not between '1970-01' and '2100-12'
    or (b.end_month is not null and (b.end_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or b.end_month not between b.start_month and '2100-12')) then
    raise exception 'Fix the budget period before moving it.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.qadr_budgets x where x.id <> b.id and x.category_id = p_category
      and x.household_owned = (p_destination is not null)
      and x.household_id is not distinct from p_destination and x.user_id is not distinct from next_user
      and (x.end_month is null or x.end_month >= b.start_month)
      and (b.end_month is null or x.start_month <= b.end_month)
  ) then
    raise exception 'A budget already overlaps these months in the destination category.' using errcode = '23P01';
  end if;
  insert into qadr_workspace_moves.permits values
    (txid_current(), 'budget', b.id, next_user, p_destination, p_destination is not null);
  update public.qadr_budgets x set user_id = next_user, household_id = p_destination,
    household_owned = (p_destination is not null), category_id = p_category where x.id = b.id;
  return b.id;
end;
$$;

revoke all on function public.qadr_apply_category_batch(jsonb,boolean,uuid),
  public.qadr_move_workspace_budget(uuid,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.qadr_apply_category_batch(jsonb,boolean,uuid),
  public.qadr_move_workspace_budget(uuid,uuid,uuid) to authenticated;
commit;
