-- Finish category moves into a household.
--
-- * Income on an account the household owns now follows a category into the
--   household, as expenses there already do, and can be re-categorised with
--   the household workflow.
-- * A personal copy is kept only when transactions, split lines, budgets or
--   shared rows in another household still need it. Recurring items, rules,
--   message suggestions and learning examples cannot point at a household
--   category, so without a copy they lose their category instead.
-- * Moving a category into a household that already has one with the same
--   name joins them: what can follow goes to the household's category, and the
--   personal one is removed unless something private still uses it. This also
--   tidies up copies left by the first version of the move.
--
-- Safe to re-run.
begin;

create or replace function public.qadr_category_move_follows(
  t public.qadr_transactions, p_home uuid, p_uid uuid
) returns boolean language sql stable security definer set search_path to '' as $$
  select t.to_account_id is null
    and coalesce(t.splits, '[]'::jsonb) = '[]'::jsonb
    and exists (
      select 1 from public.qadr_accounts a where a.id = t.account_id and (
        (a.household_owned and a.household_id = p_home and t.share_household_id is null
          and t.type in ('expense', 'income'))
        or (t.type = 'expense' and not a.household_owned and a.user_id = p_uid and t.user_id = p_uid
            and a.household_id is distinct from p_home and t.share_household_id = p_home)
      ))
$$;
revoke all on function public.qadr_category_move_follows(public.qadr_transactions, uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.qadr_category_move_counts(p_category uuid, p_home uuid, p_uid uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select base || jsonb_build_object('keeps_copy',
      (base->>'staying_transactions')::bigint > 0 or (base->>'staying_splits')::bigint > 0
      or (base->>'budgets')::bigint > 0 or (base->>'staying_household_expenses')::bigint > 0)
  from (select jsonb_build_object(
    'moving_transactions', (select count(*) from public.qadr_transactions t
      where t.category_id = p_category and public.qadr_category_move_follows(t, p_home, p_uid)),
    'staying_transactions', (select count(*) from public.qadr_transactions t
      where t.category_id = p_category and not public.qadr_category_move_follows(t, p_home, p_uid)),
    'staying_splits', (select count(*) from public.qadr_transactions t
      where jsonb_typeof(t.splits) = 'array' and exists (
        select 1 from jsonb_array_elements(t.splits) s
        where jsonb_typeof(s) = 'object' and s->>'category_id' = p_category::text)),
    'budgets', (select count(*) from public.qadr_budgets b where b.category_id = p_category),
    'recurring', (select count(*) from public.qadr_recurring r where r.category_id = p_category),
    'rules', (select count(*) from public.qadr_rules r where r.set_category_id = p_category),
    'alerts', (select count(*) from public.qadr_captured_alerts a where a.suggested_category_id = p_category),
    'examples', (select count(*) from public.qadr_ml_examples e where e.category_id = p_category),
    'staying_household_expenses', (select count(*) from public.qadr_household_expenses x
      where x.category_id = p_category and x.household_id is distinct from p_home),
    'sharing', exists (select 1 from public.qadr_categories c where c.id = p_category
      and (c.share_mode <> 'never' or c.share_household_id is not null))
  ) as base) counted
$$;
revoke all on function public.qadr_category_move_counts(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Links that a household category cannot hold, cleared when no personal copy
-- stays behind for them.
create or replace function public.qadr_category_move_clear_private_links(p_category uuid)
returns void language plpgsql security definer set search_path to '' as $$
begin
  update public.qadr_recurring r set category_id = null where r.category_id = p_category;
  update public.qadr_rules r set set_category_id = null where r.set_category_id = p_category;
  update public.qadr_captured_alerts a set suggested_category_id = null where a.suggested_category_id = p_category;
  update public.qadr_ml_examples e set category_id = null where e.category_id = p_category;
end;
$$;
revoke all on function public.qadr_category_move_clear_private_links(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.qadr_preview_category_move(p_ids uuid[], p_destination uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := public.qadr_uid();
  c public.qadr_categories;
  counts jsonb;
  target public.qadr_categories;
  result jsonb := '[]'::jsonb;
  moving bigint := 0;
  staying bigint := 0;
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 100 or p_destination is null then
    raise exception 'Select between 1 and 100 categories and a household.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.qadr_household_members m where m.household_id = p_destination
      and m.user_id = uid and m.status = 'active' and m.role in ('owner', 'editor')) then
    raise exception 'You do not have permission to edit or move items in this workspace.' using errcode = '42501';
  end if;
  for c in select * from public.qadr_categories x where x.id = any(p_ids) order by x.name, x.id loop
    if c.household_owned or c.user_id is distinct from uid then
      raise exception 'Only your own personal categories can move with their links.' using errcode = '42501';
    end if;
    counts := public.qadr_category_move_counts(c.id, p_destination, uid);
    select * into target from public.qadr_categories x
      where x.household_owned and x.household_id = p_destination
        and lower(normalize(btrim(x.name), NFC)) = lower(normalize(btrim(c.name), NFC))
      limit 1;
    if found then
      counts := counts || jsonb_build_object('merge_into', jsonb_build_object('id', target.id, 'name', target.name));
    end if;
    moving := moving + (counts->>'moving_transactions')::bigint;
    staying := staying + (counts->>'staying_transactions')::bigint;
    result := result || jsonb_build_array(counts || jsonb_build_object('id', c.id, 'name', c.name));
  end loop;
  if jsonb_array_length(result) <> cardinality(p_ids) then
    raise exception 'Category is unavailable or belongs to another workspace.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'categories', result,
    'moving_transactions', moving,
    'staying_transactions', staying,
    'transactions', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb order by x.date desc, x.id)
      from (
        select t.id, t.date, t.payee, t.amount, t.type, coalesce(a.currency, 'AED') as currency,
               a.name as account_name, t.category_id, cat.name as category_name
        from public.qadr_transactions t
        join public.qadr_accounts a on a.id = t.account_id
        join public.qadr_categories cat on cat.id = t.category_id
        where t.category_id = any(p_ids)
          and public.qadr_category_move_follows(t, p_destination, uid)
        order by t.date desc, t.id
        limit 500
      ) x
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.qadr_preview_category_move(uuid[], uuid) from public, anon, authenticated, service_role;
grant execute on function public.qadr_preview_category_move(uuid[], uuid) to authenticated;

create or replace function public.qadr_category_move_split_off(
  c public.qadr_categories, p_home uuid, p_uid uuid
) returns uuid language plpgsql security definer set search_path to '' as $$
declare
  counts jsonb := public.qadr_category_move_counts(c.id, p_home, p_uid);
  copy_id uuid;
  detaching text := coalesce(current_setting('qadr.detaching', true), '');
begin
  update public.qadr_household_expenses x set category_id = c.id, updated = now()
    from public.qadr_transactions t
   where x.transaction_id = t.id and x.household_id = p_home
     and t.category_id = c.id and public.qadr_category_move_follows(t, p_home, p_uid);

  if not (counts->>'keeps_copy')::boolean then
    perform public.qadr_category_move_clear_private_links(c.id);
    return null;
  end if;

  insert into public.qadr_categories
    (user_id, household_id, household_owned, name, description, color, emoji, sort_order)
  values (c.user_id, c.household_id, false, 'Moving ' || c.id::text, c.description, c.color,
          c.emoji, c.sort_order)
  returning id into copy_id;

  perform set_config('qadr.detaching', 'on', true);
  update public.qadr_transactions t set category_id = copy_id
   where t.category_id = c.id and not public.qadr_category_move_follows(t, p_home, p_uid);
  update public.qadr_transactions t set splits = (
      select jsonb_agg(case when jsonb_typeof(s.value) = 'object' and s.value->>'category_id' = c.id::text
                            then jsonb_set(s.value, '{category_id}', to_jsonb(copy_id::text)) else s.value end
                       order by s.ordinality)
      from jsonb_array_elements(t.splits) with ordinality s)
   where jsonb_typeof(t.splits) = 'array' and exists (
     select 1 from jsonb_array_elements(t.splits) s
     where jsonb_typeof(s) = 'object' and s->>'category_id' = c.id::text);
  perform set_config('qadr.detaching', detaching, true);

  update public.qadr_budgets b set category_id = copy_id where b.category_id = c.id;
  update public.qadr_recurring r set category_id = copy_id where r.category_id = c.id;
  update public.qadr_rules r set set_category_id = copy_id where r.set_category_id = c.id;
  update public.qadr_captured_alerts a set suggested_category_id = copy_id where a.suggested_category_id = c.id;
  update public.qadr_ml_examples e set category_id = copy_id where e.category_id = c.id;
  update public.qadr_household_expenses x
     set category_id = case when x.household_id = c.household_id then copy_id end, updated = now()
   where x.category_id = c.id and x.household_id is distinct from p_home;
  return copy_id;
end;
$$;
revoke all on function public.qadr_category_move_split_off(public.qadr_categories, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Join personal category c into the household category p_target. What can
-- follow is pointed at p_target one transaction at a time through the
-- household category workflow. Returns true when c was removed.
create or replace function public.qadr_category_move_merge(
  c public.qadr_categories, p_target uuid, p_home uuid, p_uid uuid
) returns boolean language plpgsql security definer set search_path to '' as $$
declare
  t public.qadr_transactions;
  counts jsonb;
  detaching text := coalesce(current_setting('qadr.detaching', true), '');
begin
  perform set_config('qadr.detaching', 'on', true);
  for t in select * from public.qadr_transactions x where x.category_id = c.id order by x.id for update loop
    continue when not public.qadr_category_move_follows(t, p_home, p_uid);
    insert into public.qadr_owned_category_assignment_context
      (xact, backend_pid, transaction_id, household_id, account_id, category_id)
      values (pg_current_xact_id(), pg_backend_pid(), t.id, p_home, t.account_id, p_target);
    update public.qadr_transactions x set category_id = p_target where x.id = t.id;
    delete from public.qadr_owned_category_assignment_context
      where xact = pg_current_xact_id() and backend_pid = pg_backend_pid();
  end loop;
  perform set_config('qadr.detaching', detaching, true);

  update public.qadr_household_expenses x set category_id = p_target, updated = now()
    from public.qadr_transactions moved
   where x.transaction_id = moved.id and x.household_id = p_home and moved.category_id = p_target
     and x.category_id is distinct from p_target;
  update public.qadr_household_expenses x set category_id = p_target, updated = now()
   where x.household_id = p_home and x.category_id = c.id;

  counts := public.qadr_category_move_counts(c.id, p_home, p_uid);
  if (counts->>'keeps_copy')::boolean then
    return false;
  end if;
  perform public.qadr_category_move_clear_private_links(c.id);
  delete from public.qadr_categories x where x.id = c.id;
  return true;
end;
$$;
revoke all on function public.qadr_category_move_merge(public.qadr_categories, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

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

  if transaction_row.type not in ('expense', 'income') or transaction_row.to_account_id is not null
    or transaction_row.share_household_id is not null
    or transaction_row.splits is distinct from '[]'::jsonb then
    raise exception 'Only unsplit, unshared household expenses and income can use this assignment.' using errcode = '23514';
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
revoke all on function public.qadr_assign_owned_expense_category(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_assign_owned_expense_category(uuid, uuid, uuid) to authenticated;

create or replace function public.qadr_apply_category_batch(
  p_items jsonb, p_move boolean default false, p_destination uuid default null,
  p_take_linked boolean default false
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
  in_use boolean;
  copy_id uuid;
  merge_target uuid;
  final_home uuid;
  final_owned boolean;
  scope_key text;
  locked_scopes text[] := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 100 or p_move is null or p_take_linked is null then
    raise exception 'Select between 1 and 100 categories.' using errcode = '22023';
  end if;
  -- Row locks instead of table locks. Each category row is locked FOR UPDATE
  -- below, and every write that points at a category takes FOR KEY SHARE on
  -- it first (qadr_aa_lock_category_refs), so a move and a new reference to
  -- the same category wait for each other while writes to other categories
  -- carry on. Name checks are serialized per workspace with advisory locks,
  -- taken in a fixed order so two batches cannot deadlock. A move that leaves
  -- a personal copy behind names it in the mover's personal workspace, so
  -- that scope is locked too.
  for scope_key in
    select distinct k from (
      select case
        when p_move then coalesce('household:' || p_destination::text, 'user:' || uid::text)
        when x.household_owned then 'household:' || x.household_id::text
        else 'user:' || uid::text end as k
      from jsonb_array_elements(p_items) e
      join public.qadr_categories x on x.id::text = e.value->>'id'
      union all
      select 'user:' || uid::text where p_move and p_take_linked
    ) scopes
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
    copy_id := null;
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
      in_use := c.share_mode <> 'never' or c.share_household_id is not null
        or exists (select 1 from public.qadr_transactions t where t.category_id = c.id or
          exists (select 1 from jsonb_array_elements(case when jsonb_typeof(t.splits) = 'array' then t.splits else '[]'::jsonb end) s
                    where s->>'category_id' = c.id::text))
        or exists (select 1 from public.qadr_household_expenses s where s.category_id = c.id)
        or exists (select 1 from public.qadr_budgets b where b.category_id = c.id)
        or exists (select 1 from public.qadr_captured_alerts a where a.suggested_category_id = c.id)
        or exists (select 1 from public.qadr_ml_examples e where e.category_id = c.id)
        or exists (select 1 from public.qadr_recurring r where r.category_id = c.id)
        or exists (select 1 from public.qadr_rules r where r.set_category_id = c.id);
      if in_use and not p_take_linked then
        raise exception 'Category "%" is in use. Reassign its linked entries or use a new category in the destination. No items were changed.', c.name using errcode = '23514';
      end if;
      if in_use and (c.household_owned or not final_owned) then
        raise exception 'Category "%" is in use. Only a personal category can move into a household with its transactions. No items were changed.', c.name using errcode = '23514';
      end if;
    end if;
    if (item ? 'name' and jsonb_typeof(item->'name') <> 'string')
      or (item ? 'description' and (jsonb_typeof(item->'description') <> 'string' or length(item->>'description') > 500))
      or (item ? 'color' and (jsonb_typeof(item->'color') <> 'string' or item->>'color' !~ '^#[0-9a-fA-F]{6}$')) then
      raise exception 'Check the category name, description and color.' using errcode = '22023';
    end if;
    next_name := case when item ? 'name' or will_move
      then normalize(btrim(coalesce(item->>'name', c.name)), NFC) else c.name end;
    changing_name := next_name is distinct from c.name;
    -- Moving into a household that already has a category of that name joins
    -- the two: what can follow goes to the household's category, and the
    -- personal one stays only if something private still points at it.
    if will_move and p_take_linked and final_owned and not c.household_owned then
      select x.id into merge_target from public.qadr_categories x
        where x.household_owned and x.household_id = final_home
          and lower(normalize(btrim(x.name), NFC)) = lower(next_name)
        for update;
      if found then
        perform public.qadr_category_move_merge(c, merge_target, final_home, uid);
        continue;
      end if;
    end if;
    if (changing_name or will_move) and (length(next_name) not between 1 and 80 or exists (
      select 1 from public.qadr_categories x where x.id <> c.id and
        x.household_owned = final_owned and x.household_id is not distinct from final_home
        and x.user_id is not distinct from move_to_user
        and lower(normalize(btrim(x.name), NFC)) = lower(next_name)
    )) then
      raise exception 'Choose a non-empty, unique name for "%" in that workspace.', c.name using errcode = '23505';
    end if;
    if will_move then
      if in_use then
        copy_id := public.qadr_category_move_split_off(c, final_home, uid);
      end if;
      insert into qadr_workspace_moves.permits values
        (txid_current(), 'category', c.id, move_to_user, final_home, final_owned);
      update public.qadr_categories x set user_id = move_to_user, household_id = final_home,
        household_owned = final_owned, name = next_name,
        description = coalesce(item->>'description', c.description), color = coalesce(item->>'color', c.color),
        share_mode = case when in_use then 'never' else x.share_mode end,
        share_household_id = case when in_use then null else x.share_household_id end,
        share_percent = case when in_use then 100 else x.share_percent end,
        share_account_ids = case when in_use then '[]'::jsonb else x.share_account_ids end
      where x.id = c.id;
      if copy_id is not null then
        -- The original has left the personal workspace, so its name is free.
        update public.qadr_categories x set name = c.name, share_mode = c.share_mode,
          share_household_id = c.share_household_id, share_percent = c.share_percent,
          share_account_ids = c.share_account_ids
        where x.id = copy_id;
      end if;
    else
      update public.qadr_categories x set name = next_name,
        description = coalesce(item->>'description', c.description), color = coalesce(item->>'color', c.color)
      where x.id = c.id;
    end if;
  end loop;
  return ids;
end;
$$;

revoke all on function public.qadr_apply_category_batch(jsonb,boolean,uuid,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_apply_category_batch(jsonb,boolean,uuid,boolean) to authenticated;
commit;

notify pgrst, 'reload schema';
