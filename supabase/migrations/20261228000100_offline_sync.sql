-- Offline sync: lets a device fetch only what changed since its last visit.
--
-- 1. Indexes on "updated" so "rows changed since" reads stay cheap.
-- 2. A tombstone per deleted row (table, id, time and who may see it), so a
--    device can drop rows deleted elsewhere without re-reading whole tables.
--    Tombstones hold no row data and are pruned after 90 days; a device that
--    was away longer compares ids instead.
begin;

create index if not exists qadr_transactions_updated_idx on public.qadr_transactions using btree (updated);
create index if not exists qadr_accounts_updated_idx on public.qadr_accounts using btree (updated);
create index if not exists qadr_categories_updated_idx on public.qadr_categories using btree (updated);
create index if not exists qadr_budgets_updated_idx on public.qadr_budgets using btree (updated);
create index if not exists qadr_rules_updated_idx on public.qadr_rules using btree (updated);
create index if not exists qadr_user_settings_updated_idx on public.qadr_user_settings using btree (updated);

create table if not exists public.qadr_sync_tombstones (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id uuid not null,
  -- The row's owner, and households whose members could see the row.
  user_id uuid,
  household_ids uuid[] not null default '{}',
  deleted_at timestamptz not null default now()
);

create index if not exists qadr_sync_tombstones_deleted_at_idx on public.qadr_sync_tombstones using btree (deleted_at);
create index if not exists qadr_sync_tombstones_user_idx on public.qadr_sync_tombstones using btree (user_id, deleted_at);

alter table public.qadr_sync_tombstones enable row level security;

drop policy if exists "tombstones_select" on public.qadr_sync_tombstones;
create policy "tombstones_select" on public.qadr_sync_tombstones for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from unnest(household_ids) h(hid)
       where public.qadr_is_household_member(h.hid)
    )
  );

-- Only the trigger writes tombstones.
revoke all on table public.qadr_sync_tombstones from anon, authenticated;
grant select on table public.qadr_sync_tombstones to authenticated;

create or replace function public.qadr_record_tombstone()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare
  row_json jsonb := to_jsonb(old);
  homes uuid[] := '{}';
begin
  if row_json ? 'household_id' and nullif(row_json->>'household_id', '') is not null then
    homes := array[(row_json->>'household_id')::uuid];
  end if;
  if tg_table_name = 'qadr_transactions' then
    -- A transaction is visible through either of its accounts' households.
    select coalesce(array_agg(distinct a.household_id) filter (where a.household_id is not null), '{}')
      into homes
      from public.qadr_accounts a
     where a.id in (old.account_id, old.to_account_id);
  end if;
  insert into public.qadr_sync_tombstones (table_name, row_id, user_id, household_ids)
  values (tg_table_name, old.id, nullif(row_json->>'user_id', '')::uuid, homes);
  return old;
end;
$$;

revoke all on function public.qadr_record_tombstone() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['qadr_transactions', 'qadr_accounts', 'qadr_categories', 'qadr_budgets', 'qadr_rules', 'qadr_user_settings']
  loop
    execute format('drop trigger if exists qadr_sync_tombstone on public.%I', t);
    execute format(
      'create trigger qadr_sync_tombstone after delete on public.%I for each row execute function public.qadr_record_tombstone()',
      t
    );
  end loop;
end $$;

-- Keep the table small: drop tombstones older than 90 days, at most once an hour.
create or replace function public.qadr_prune_tombstones()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if not exists (
    select 1 from public.qadr_sync_tombstones
     where deleted_at < now() - interval '90 days' limit 1
  ) then
    return null;
  end if;
  delete from public.qadr_sync_tombstones where deleted_at < now() - interval '90 days';
  return null;
end;
$$;

revoke all on function public.qadr_prune_tombstones() from public, anon, authenticated;

drop trigger if exists qadr_prune_tombstones on public.qadr_sync_tombstones;
create trigger qadr_prune_tombstones after insert on public.qadr_sync_tombstones
  for each statement execute function public.qadr_prune_tombstones();

commit;
