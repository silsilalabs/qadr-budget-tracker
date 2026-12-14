-- Owned category management contract. Do not enable creation while old clients
-- cannot back up owned workspace data, or until scoped link/retirement exists.
begin;

create table public.qadr_owned_category_rollout (
  singleton boolean primary key check (singleton),
  enabled boolean not null default false
);
insert into public.qadr_owned_category_rollout (singleton) values (true);
alter table public.qadr_owned_category_rollout enable row level security;
revoke all on public.qadr_owned_category_rollout from public, anon, authenticated, service_role;

create function public.qadr_owned_category_capability(p_household_id uuid)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare enabled boolean;
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  select r.enabled into enabled from public.qadr_owned_category_rollout r where r.singleton;
  return jsonb_build_object(
    'enabled', coalesce(enabled, false),
    'can_write', coalesce(enabled, false) and public.qadr_is_household_editor(p_household_id)
  );
end;
$$;

create function public.qadr_save_owned_category(
  p_household_id uuid, p_name text, p_id uuid default null
)
returns public.qadr_categories language plpgsql security definer set search_path to ''
as $$
declare result public.qadr_categories;
begin
  if not public.qadr_is_household_editor(p_household_id) then
    raise exception 'Household editor role required.' using errcode = '42501';
  end if;
  if not coalesce((select enabled from public.qadr_owned_category_rollout where singleton), false) then
    raise exception 'Household-owned categories are not enabled.' using errcode = '55000';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Enter a category name up to 80 characters.' using errcode = '23514';
  end if;
  if p_id is null then
    insert into public.qadr_categories (name, user_id, household_id, household_owned)
      values (normalize(btrim(p_name), NFC), null, p_household_id, true)
      returning * into result;
  else
    update public.qadr_categories set name = normalize(btrim(p_name), NFC)
      where id = p_id and household_owned and household_id = p_household_id
      returning * into result;
    if not found then raise exception 'Household category not found.' using errcode = 'P0002'; end if;
  end if;
  return result;
end;
$$;

-- Legacy data adapters must not reassign existing owned references or accept
-- new references to rows their category list cannot represent. Other fields
-- and other legacy category changes keep their original behavior.
create function public.qadr_protect_owned_category_link()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  oldrow jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  newrow jsonb := to_jsonb(new);
  field text := tg_argv[0];
begin
  if (oldrow->field) is distinct from (newrow->field) and exists (
    select 1 from public.qadr_categories c
    where c.household_owned and c.id::text in (oldrow->>field, newrow->>field)
  ) then
    raise exception 'Household category links need a compatible workflow.' using errcode = '23514';
  end if;
  if tg_table_name = 'qadr_transactions' and (oldrow->'splits') is distinct from (newrow->'splits')
    and exists (
      select 1 from jsonb_array_elements(
        (case when jsonb_typeof(oldrow->'splits') = 'array' then oldrow->'splits' else '[]'::jsonb end)
        || (case when jsonb_typeof(newrow->'splits') = 'array' then newrow->'splits' else '[]'::jsonb end)
      ) s
      join public.qadr_categories c on c.id::text = s->>'category_id'
      where c.household_owned
    ) then
    raise exception 'Household category split links need a compatible workflow.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger qadr_protect_owned_category_link before insert or update of category_id, splits on public.qadr_transactions
  for each row execute function public.qadr_protect_owned_category_link('category_id');
create trigger qadr_protect_owned_category_link before insert or update of category_id on public.qadr_recurring
  for each row execute function public.qadr_protect_owned_category_link('category_id');
create trigger qadr_protect_owned_category_link before insert or update of category_id on public.qadr_budgets
  for each row execute function public.qadr_protect_owned_category_link('category_id');
create trigger qadr_protect_owned_category_link before insert or update of set_category_id on public.qadr_rules
  for each row execute function public.qadr_protect_owned_category_link('set_category_id');
create trigger qadr_protect_owned_category_link before insert or update of suggested_category_id on public.qadr_captured_alerts
  for each row execute function public.qadr_protect_owned_category_link('suggested_category_id');
create trigger qadr_protect_owned_category_link before insert or update of category_id on public.qadr_ml_examples
  for each row execute function public.qadr_protect_owned_category_link('category_id');

-- Stop before a legacy household-removal workflow detaches data. The owned
-- category itself is not retired by merely removing a member or creator.
create function public.qadr_guard_owned_category_teardown()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if exists (select 1 from public.qadr_categories c where c.household_owned and c.household_id = old.id) then
    raise exception 'Household-owned categories must be retired before removing this household.' using errcode = '23514';
  end if;
  return old;
end;
$$;
create trigger qadr_guard_owned_category_teardown before delete on public.qadr_households
  for each row execute function public.qadr_guard_owned_category_teardown();

-- Check memberships on the server, not a client cache or filtered ledger. Even
-- an empty namespace with creation enabled could change mid-backup.
create function public.qadr_can_roundtrip_portable_backup()
returns boolean language sql stable security definer set search_path to ''
as $$
  select auth.uid() is not null and not exists (
    select 1 from public.qadr_household_members m
    where m.user_id = auth.uid() and m.status = 'active'
      and (
        exists (select 1 from public.qadr_owned_category_rollout r where r.singleton and r.enabled)
        or exists (select 1 from public.qadr_categories c where c.household_owned and c.household_id = m.household_id)
      )
  );
$$;
revoke execute on function public.qadr_owned_category_capability(uuid),
  public.qadr_save_owned_category(uuid, text, uuid),
  public.qadr_protect_owned_category_link(), public.qadr_guard_owned_category_teardown(),
  public.qadr_can_roundtrip_portable_backup() from public, anon, authenticated, service_role;
grant execute on function public.qadr_owned_category_capability(uuid),
  public.qadr_save_owned_category(uuid, text, uuid),
  public.qadr_can_roundtrip_portable_backup() to authenticated;

commit;
