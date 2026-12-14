-- Move metadata explicitly without making old expenses or personal rules shared.
begin;

create schema if not exists qadr_workspace_moves;
revoke all on schema qadr_workspace_moves from public, anon, authenticated, service_role;
create table qadr_workspace_moves.permits (
  xid bigint not null,
  item_type text not null,
  item_id uuid not null,
  user_id uuid,
  household_id uuid,
  household_owned boolean not null,
  primary key (xid, item_type, item_id)
);
revoke all on qadr_workspace_moves.permits from public, anon, authenticated, service_role;

create function public.qadr_consume_workspace_move(
  p_kind text, p_id uuid, p_user uuid, p_home uuid, p_owned boolean
) returns boolean language plpgsql security definer set search_path to '' as $$
begin
  delete from qadr_workspace_moves.permits p where p.xid = txid_current()
    and p.item_type = p_kind and p.item_id = p_id
    and p.user_id is not distinct from p_user and p.household_id is not distinct from p_home
    and p.household_owned = p_owned;
  return found;
end;
$$;
revoke all on function public.qadr_consume_workspace_move(text,uuid,uuid,uuid,boolean) from public, anon, authenticated, service_role;

create function public.qadr_workspace_move_authorized(
  p_kind text, p_id uuid, p_user uuid, p_home uuid, p_owned boolean
) returns boolean language sql security definer set search_path to '' as $$
  select exists (
    select 1 from qadr_workspace_moves.permits p where p.xid = txid_current()
      and p.item_type = p_kind and p.item_id = p_id
      and p.user_id is not distinct from p_user and p.household_id is not distinct from p_home
      and p.household_owned = p_owned
  )
$$;
revoke all on function public.qadr_workspace_move_authorized(text,uuid,uuid,uuid,boolean) from public, anon, authenticated, service_role;

-- Keep the ordinary timestamp semantics local to these two tables. An exact
-- transaction-scoped permit is stronger than the legacy generic qadr.rpc GUC.
create function public.qadr_touch_workspace_item()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  permitted boolean;
begin
  if tg_op = 'UPDATE' then
    permitted := public.qadr_consume_workspace_move(
      case tg_table_name when 'qadr_categories' then 'category' else 'budget' end,
      old.id, new.user_id, new.household_id, new.household_owned
    );
    if new.user_id is distinct from old.user_id and not permitted
      and coalesce(current_setting('qadr.rpc', true), '') <> 'on' then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.created := old.created;
  end if;
  new.updated := now();
  return new;
end;
$$;
revoke all on function public.qadr_touch_workspace_item() from public, anon, authenticated, service_role;
drop trigger qadr_touch on public.qadr_categories;
create trigger qadr_touch before insert or update on public.qadr_categories
  for each row execute function public.qadr_touch_workspace_item();
drop trigger qadr_touch on public.qadr_budgets;
create trigger qadr_touch before insert or update on public.qadr_budgets
  for each row execute function public.qadr_touch_workspace_item();

create or replace function public.qadr_category_ownership_identity_guard()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if public.qadr_workspace_move_authorized('category', old.id, new.user_id, new.household_id, new.household_owned) then return new; end if;
  if new.household_owned is distinct from old.household_owned
     or (old.household_owned and
         (new.household_id is distinct from old.household_id
           or new.user_id is distinct from old.user_id)) then
    raise exception 'Category ownership cannot be changed here.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace function public.qadr_owned_budget_identity_guard()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare owned_category_home uuid;
begin
  if tg_op = 'UPDATE' then
    if public.qadr_workspace_move_authorized('budget', old.id, new.user_id, new.household_id, new.household_owned) then return new; end if;
    if new.household_owned is distinct from old.household_owned
      or (old.household_owned and new.household_id is distinct from old.household_id) then
      raise exception 'Budget ownership cannot be changed.' using errcode = '42501';
    end if;
  end if;
  select c.household_id into owned_category_home from public.qadr_categories c
    where c.id = new.category_id and c.household_owned;
  if new.household_owned then
    if owned_category_home is null or owned_category_home is distinct from new.household_id then
      raise exception 'Choose a category owned by this household.' using errcode = '42501';
    end if;
  elsif owned_category_home is not null then
    if tg_op = 'INSERT' or new.category_id is distinct from old.category_id
      or (new.household_id is distinct from old.household_id and new.household_id is not null) then
      raise exception 'This category needs a household-owned budget.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and not old.household_owned
    and new.category_id is distinct from old.category_id and exists (
      select 1 from public.qadr_categories c where c.id = old.category_id and c.household_owned
    ) then
    raise exception 'Household category links need a compatible workflow.' using errcode = '23514';
  end if;
  return new;
end;
$$;
-- Editors may add to a workspace; only an owner may remove a jointly owned item.
create function public.qadr_lock_workspace_move_role(p_home uuid, p_feature text, p_owner boolean)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_home is null then return; end if;
  perform 1 from public.qadr_household_members m where m.household_id = p_home
     and m.user_id = auth.uid() and m.status = 'active'
     and (m.role = 'owner' or (not p_owner and m.role = 'editor')) for share;
  if not found then
    raise exception 'You do not have permission to edit or move items in this workspace.' using errcode = '42501';
  end if;
  if not public.qadr_lock_owned_household_enabled(p_home, p_feature) then
    raise exception 'Editing is not enabled in that household workspace.' using errcode = '55000';
  end if;
end;
$$;
revoke all on function public.qadr_lock_workspace_move_role(uuid,text,boolean) from public, anon, authenticated, service_role;

create function public.qadr_apply_category_batch(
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
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 100 or p_move is null then
    raise exception 'Select between 1 and 100 categories.' using errcode = '22023';
  end if;
  -- Serialize category moves/names and reference checks with writes, but only
  -- for explicit moves. Fail/retry rather than waiting on an active import.
  if p_move then
    lock table public.qadr_budgets, public.qadr_captured_alerts, public.qadr_household_expenses,
      public.qadr_ml_examples, public.qadr_recurring, public.qadr_rules, public.qadr_transactions
      in share row exclusive mode;
  end if;
  lock table public.qadr_categories in share row exclusive mode;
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

create function public.qadr_move_workspace_budget(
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
  lock table public.qadr_budgets, public.qadr_categories in share row exclusive mode;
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
