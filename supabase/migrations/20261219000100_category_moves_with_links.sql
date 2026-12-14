-- Move a personal category into a household workspace even when it is in use.
--
-- Until now qadr_apply_category_batch refused to move a category that any
-- transaction, budget, rule or other record pointed at. With p_take_linked the
-- move goes ahead after the person has seen qadr_preview_category_move:
--
-- * Expenses that the household can hold under one of its own categories go
--   with the category and keep pointing at it. That is an unsplit, unshared
--   expense on an account the destination household owns, or an unsplit
--   expense on the mover's own personal account that is already shared with
--   that household (personal-card attribution). Shared expense rows of the
--   destination follow too.
-- * Everything else stays in the personal workspace under a personal copy of
--   the category, with the original name, colour and sharing setting: other
--   transactions, split lines, budgets, recurring items, rules, captured
--   alert suggestions and learning examples. The copy is made only when
--   something stays behind.
--
-- Nothing is shared that was not shared before, and no amounts change.
-- Moves out of a household, or between households, still need the category
-- to be unused. Safe to re-run.
begin;

-- Does this transaction go with a personal category moving into p_home?
create or replace function public.qadr_category_move_follows(
  t public.qadr_transactions, p_home uuid, p_uid uuid
) returns boolean language sql stable security definer set search_path to '' as $$
  select t.type = 'expense' and t.to_account_id is null
    and coalesce(t.splits, '[]'::jsonb) = '[]'::jsonb
    and exists (
      select 1 from public.qadr_accounts a where a.id = t.account_id and (
        (a.household_owned and a.household_id = p_home and t.share_household_id is null)
        or (not a.household_owned and a.user_id = p_uid and t.user_id = p_uid
            and a.household_id is distinct from p_home and t.share_household_id = p_home)
      ))
$$;
revoke all on function public.qadr_category_move_follows(public.qadr_transactions, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Counts of what a category points at, split into what follows a move into
-- p_home and what stays behind.
create or replace function public.qadr_category_move_counts(p_category uuid, p_home uuid, p_uid uuid)
returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object(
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
  )
$$;
revoke all on function public.qadr_category_move_counts(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

-- What moving these personal categories into p_destination would take along.
-- Read-only. The transaction list holds the newest 500 that would move.
create or replace function public.qadr_preview_category_move(p_ids uuid[], p_destination uuid)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare
  uid uuid := public.qadr_uid();
  c public.qadr_categories;
  counts jsonb;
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
        select t.id, t.date, t.payee, t.amount, coalesce(a.currency, 'AED') as currency,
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

-- Before a linked personal category moves into p_home: make a personal copy
-- for whatever stays behind and point those records at it. Returns the copy's
-- id, or null when everything goes along. The copy carries a placeholder name
-- until the original has left the personal workspace (category names are
-- unique per person); qadr_apply_category_batch then gives it the old name.
create or replace function public.qadr_category_move_split_off(
  c public.qadr_categories, p_home uuid, p_uid uuid
) returns uuid language plpgsql security definer set search_path to '' as $$
declare
  counts jsonb := public.qadr_category_move_counts(c.id, p_home, p_uid);
  copy_id uuid;
  detaching text := coalesce(current_setting('qadr.detaching', true), '');
begin
  -- Point the shared rows of followers at the category itself. The household
  -- shows only categories that it owns, so these held no category until now.
  update public.qadr_household_expenses x set category_id = c.id, updated = now()
    from public.qadr_transactions t
   where x.transaction_id = t.id and x.household_id = p_home
     and t.category_id = c.id and public.qadr_category_move_follows(t, p_home, p_uid);

  if (counts->>'staying_transactions')::bigint = 0 and (counts->>'staying_splits')::bigint = 0
     and (counts->>'budgets')::bigint = 0 and (counts->>'recurring')::bigint = 0
     and (counts->>'rules')::bigint = 0 and (counts->>'alerts')::bigint = 0
     and (counts->>'examples')::bigint = 0 and (counts->>'staying_household_expenses')::bigint = 0
     and not (counts->>'sharing')::boolean then
    return null;
  end if;

  -- The copy starts with sharing off, so pointing expenses at it cannot share
  -- any of them automatically. The sharing setting is copied over afterwards.
  insert into public.qadr_categories
    (user_id, household_id, household_owned, name, description, color, emoji, sort_order)
  values (c.user_id, c.household_id, false, 'Moving ' || c.id::text, c.description, c.color,
          c.emoji, c.sort_order)
  returning id into copy_id;

  -- Only the category reference changes on these rows. The transaction
  -- guards would re-check account edit rights for rows that other members
  -- wrote on a shared account; skip them as the household detach does.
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
  -- Shared rows in other households: a household sees only its own categories.
  update public.qadr_household_expenses x
     set category_id = case when x.household_id = c.household_id then copy_id end, updated = now()
   where x.category_id = c.id and x.household_id is distinct from p_home;
  return copy_id;
end;
$$;
revoke all on function public.qadr_category_move_split_off(public.qadr_categories, uuid, uuid)
  from public, anon, authenticated, service_role;

drop function if exists public.qadr_apply_category_batch(jsonb, boolean, uuid);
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
