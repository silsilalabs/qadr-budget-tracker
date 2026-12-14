-- Household v2, part 1: roles and ownership.
--
-- * Permissions come from qadr_household_members alone. qadr_households.owner_id
--   now only records who created the household; it no longer grants anything.
-- * A household can have any number of owners. Owners can change roles.
-- * A household always keeps at least one active owner: when the last owner
--   goes (leave, removal, deleted login), the longest-standing member is
--   promoted. When the last member goes, the household is deleted.
-- * Leaving never deletes the household for the others. Accounts and budgets
--   the leaver shared return to them as private records.
-- * Invites can be made by any owner, expire after 7 days and can be locked to
--   an email address.
--
-- Safe to re-run (if you re-run it after 20261210000100_household_accounts.sql,
-- re-run that one too: it replaces some of the same functions). Apply before deploying the app version that uses
-- qadr_household_leave / qadr_household_set_role / qadr_household_remove_member.

begin;

-- 1. One-time backfill: every creator gets an active owner membership --------
-- Runs only on the first apply (before joined_at exists). On a re-run owner_id
-- is history, not authorization: a creator who has since left or been demoted
-- must not get their access back.

do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'qadr_household_members'
                    and column_name = 'joined_at') then
    update public.qadr_household_members m
       set role = 'owner'
      from public.qadr_households h
     where m.household_id = h.id and m.user_id = h.owner_id
       and m.status = 'active' and m.role <> 'owner';

    insert into public.qadr_household_members (household_id, user_id, role, status, invite_code, member_email)
    select h.id, h.owner_id, 'owner', 'active', null, coalesce(u.email, '')
      from public.qadr_households h
      left join auth.users u on u.id = h.owner_id
     where h.owner_id is not null
       and not exists (select 1 from public.qadr_household_members m
                        where m.household_id = h.id and m.user_id = h.owner_id);
  end if;
end $$;

-- 2. Columns -----------------------------------------------------------------

alter table public.qadr_household_members
  add column if not exists invited_by uuid,
  add column if not exists invite_expires_at timestamptz,
  add column if not exists invite_email text,
  add column if not exists joined_at timestamptz;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'qadr_household_members_invited_by_fkey') then
    alter table public.qadr_household_members
      add constraint qadr_household_members_invited_by_fkey
      foreign key (invited_by) references auth.users(id) on delete set null;
  end if;
end $$;

update public.qadr_household_members
   set joined_at = created
 where status = 'active' and joined_at is null;

-- Existing pending codes had no expiry. Give them 7 days from now.
update public.qadr_household_members
   set invite_expires_at = now() + interval '7 days'
 where status = 'pending' and invite_expires_at is null;

-- The creator column must not take the household down with it when that login
-- is deleted.
alter table public.qadr_households alter column owner_id drop not null;
alter table public.qadr_households alter column user_id drop not null;
alter table public.qadr_households drop constraint if exists qadr_households_owner_id_fkey;
alter table public.qadr_households drop constraint if exists qadr_households_user_id_fkey;
alter table public.qadr_households
  add constraint qadr_households_owner_id_fkey foreign key (owner_id) references auth.users(id) on delete set null,
  add constraint qadr_households_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- New households: the creator's owner row records when they joined.
create or replace function public.qadr_household_after_insert()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.qadr_household_members (household_id, user_id, role, status, invite_code, member_email, joined_at)
  values (new.id, new.owner_id, 'owner', 'active', null, (select u.email from auth.users u where u.id = new.owner_id), now())
  on conflict do nothing;
  return new;
end $function$;

-- 3. Membership checks: members table only -----------------------------------------

create or replace function public.qadr_is_household_member(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select hid is not null and exists (
    select 1 from public.qadr_household_members m
     where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active')
$function$;

create or replace function public.qadr_is_household_editor(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select hid is not null and exists (
    select 1 from public.qadr_household_members m
     where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'
       and m.role in ('owner', 'editor'))
$function$;

create or replace function public.qadr_is_household_owner(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select hid is not null and exists (
    select 1 from public.qadr_household_members m
     where m.household_id = hid and m.user_id = auth.uid() and m.status = 'active'
       and m.role = 'owner')
$function$;

create or replace function public.qadr_check_can_share(uid uuid, hid uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if hid is null then return; end if;
  if not exists (select 1 from public.qadr_households h where h.id = hid) then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.qadr_household_members m
                  where m.household_id = hid and m.user_id = uid
                    and m.status = 'active' and m.role in ('owner', 'editor')) then
    raise exception 'Join this household as an editor before sharing.' using errcode = '42501';
  end if;
end $function$;

-- Same checks as before, minus the owner_id shortcut (a former creator who left
-- must not keep write access).
create or replace function public.qadr_transaction_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := new.user_id;
begin
  if not exists (select 1 from public.qadr_accounts a where a.id = new.account_id
      and (a.user_id = uid or (a.household_id is not null and exists (
        select 1 from public.qadr_household_members m
         where m.household_id = a.household_id and m.user_id = uid
           and m.status = 'active' and m.role in ('owner', 'editor'))))) then
    raise exception 'Account must belong to the same user' using errcode = '23514';
  end if;
  if new.type = 'transfer' and (new.to_account_id is null or new.to_account_id = new.account_id or new.category_id is not null) then
    raise exception 'A transfer requires two different accounts and no category' using errcode = '23514';
  end if;
  if new.type <> 'transfer' and new.to_account_id is not null then
    raise exception 'Only a transfer has a receiving account' using errcode = '23514';
  end if;
  if new.to_account_id is not null and not exists (select 1 from public.qadr_accounts a where a.id = new.to_account_id
      and (a.user_id = uid or (a.household_id is not null and a.household_id = (select a2.household_id from public.qadr_accounts a2 where a2.id = new.account_id)))) then
    raise exception 'Receiving account must belong to the same user' using errcode = '23514';
  end if;
  if new.category_id is not null and not exists (select 1 from public.qadr_categories c where c.id = new.category_id
      and (c.user_id = uid or (c.household_id is not null and exists (
        select 1 from public.qadr_household_members m
         where m.household_id = c.household_id and m.user_id = uid and m.status = 'active')))) then
    raise exception 'Category must belong to the same user' using errcode = '23514';
  end if;
  return new;
end $function$;

-- Serialises every change that can affect "at least one owner" for a household.
create or replace function public.qadr_household_lock(hid uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  perform 1 from public.qadr_households h where h.id = hid for update;
end $function$;

-- 4. Guards ----------------------------------------------------------------------

-- owner_id / user_id are "created by" now: clients still can't rewrite them,
-- but the FK may null them when that login is deleted.
create or replace function public.qadr_household_guard()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id and new.owner_id is not null then
    raise exception 'Household creator cannot change' using errcode = '42501';
  end if;
  return new;
end $function$;

create or replace function public.qadr_touch()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) ? 'user_id' and (to_jsonb(new)->>'user_id') is distinct from (to_jsonb(old)->>'user_id')
       and tg_table_name <> 'qadr_household_members'
       and not (tg_table_name = 'qadr_households' and (to_jsonb(new)->>'user_id') is null) then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.created := old.created;
  end if;
  new.updated := now();
  return new;
end $function$;

-- Keep at least one active owner; delete a household nobody is left in.
create or replace function public.qadr_household_keep_owner()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare hid uuid := coalesce(old.household_id, new.household_id); heir uuid;
begin
  if not exists (select 1 from public.qadr_households h where h.id = hid) then return null; end if;
  perform public.qadr_household_lock(hid);
  if exists (select 1 from public.qadr_household_members m
              where m.household_id = hid and m.status = 'active' and m.role = 'owner') then
    return null;
  end if;
  select m.id into heir from public.qadr_household_members m
   where m.household_id = hid and m.status = 'active' and m.user_id is not null
   order by case m.role when 'editor' then 0 else 1 end, coalesce(m.joined_at, m.created), m.id
   limit 1;
  if heir is not null then
    perform set_config('qadr.rpc', 'on', true);
    update public.qadr_household_members set role = 'owner' where id = heir;
  else
    delete from public.qadr_households where id = hid;
  end if;
  return null;
end $function$;

drop trigger if exists qadr_household_keep_owner on public.qadr_household_members;
create trigger qadr_household_keep_owner
  after update of role, status or delete on public.qadr_household_members
  for each row execute function public.qadr_household_keep_owner();

-- A member who leaves or is removed takes back the accounts and budgets they
-- shared. Categories they shared stay with the household because other
-- members' transactions may use them.
create or replace function public.qadr_household_release_member(hid uuid, member_uid uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if hid is null or member_uid is null then return; end if;
  update public.qadr_accounts set household_id = null where household_id = hid and user_id = member_uid;
  update public.qadr_budgets set household_id = null where household_id = hid and user_id = member_uid;
end $function$;

-- 5. RPCs ------------------------------------------------------------------------------

drop function if exists public.qadr_household_invite(uuid, text);
create or replace function public.qadr_household_invite(household_id uuid, role text default 'editor', invite_email text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); code text; m public.qadr_household_members;
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; i int;
  email text := nullif(lower(trim(coalesce($3, ''))), '');
begin
  if not exists (select 1 from public.qadr_households h where h.id = $1) then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.qadr_household_members x where x.household_id = $1 and x.user_id = uid
                  and x.status = 'active' and x.role = 'owner') then
    raise exception 'Only household owners can create invites.' using errcode = '42501'; end if;
  if $2 not in ('owner', 'editor', 'viewer') then
    raise exception 'Unknown role.' using errcode = '22023'; end if;
  loop
    code := '';
    for i in 1..8 loop code := code || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1); end loop;
    exit when not exists (select 1 from public.qadr_household_members x where x.invite_code = code);
  end loop;
  perform set_config('qadr.rpc', 'on', true);
  insert into public.qadr_household_members (household_id, user_id, role, status, invite_code, member_email,
                                             invited_by, invite_expires_at, invite_email)
  values ($1, null, $2, 'pending', code, '', uid, now() + interval '7 days', email)
  returning * into m;
  return to_jsonb(m);
end $function$;

create or replace function public.qadr_household_join(code text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); m public.qadr_household_members; h public.qadr_households;
  c text := upper(trim($1)); my_email text;
begin
  if c = '' then raise exception 'Invite code is required.' using errcode = '22023'; end if;
  select * into m from public.qadr_household_members x where x.invite_code = c and x.status = 'pending' for update;
  if not found or (m.invite_expires_at is not null and m.invite_expires_at < now()) then
    raise exception 'Invalid or expired invite code.' using errcode = 'P0002'; end if;
  select coalesce(u.email, '') into my_email from auth.users u where u.id = uid;
  if m.invite_email is not null and lower(coalesce(my_email, '')) <> m.invite_email then
    raise exception 'This invite is for a different email address.' using errcode = '42501'; end if;
  select * into h from public.qadr_households x where x.id = m.household_id;
  if exists (select 1 from public.qadr_household_members x where x.household_id = h.id and x.user_id = uid and x.status = 'active') then
    raise exception 'You are already a member of this household.' using errcode = '22023'; end if;
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_household_members x set user_id = uid, status = 'active', invite_code = null,
    member_email = coalesce(my_email, ''), joined_at = now()
  where x.id = m.id returning * into m;
  return jsonb_build_object('household', jsonb_build_object('id', h.id, 'name', h.name, 'owner_id', h.owner_id), 'member', to_jsonb(m));
end $function$;

-- Change a member's role (owners only). Refuses to leave the household without an owner.
create or replace function public.qadr_household_set_role(member_id uuid, role text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); m public.qadr_household_members;
begin
  if $2 not in ('owner', 'editor', 'viewer') then
    raise exception 'Unknown role.' using errcode = '22023'; end if;
  select * into m from public.qadr_household_members x where x.id = $1;
  if not found then raise exception 'Member not found.' using errcode = 'P0002'; end if;
  perform public.qadr_household_lock(m.household_id);
  select * into m from public.qadr_household_members x where x.id = $1 for update;
  if not exists (select 1 from public.qadr_household_members x where x.household_id = m.household_id and x.user_id = uid
                  and x.status = 'active' and x.role = 'owner') then
    raise exception 'Only household owners can change roles.' using errcode = '42501'; end if;
  if m.role = 'owner' and $2 <> 'owner' and m.status = 'active' and not exists (
      select 1 from public.qadr_household_members x where x.household_id = m.household_id and x.id <> m.id
         and x.status = 'active' and x.role = 'owner') then
    raise exception 'Make someone else an owner first.' using errcode = '22023'; end if;
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_household_members x set role = $2 where x.id = m.id returning * into m;
  return to_jsonb(m);
end $function$;

-- Leave a household. The last owner names a successor when others remain.
-- Returns {"deleted": true} when the household had nobody else and was removed.
create or replace function public.qadr_household_leave(household_id uuid, successor_member_id uuid default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); me public.qadr_household_members; heir public.qadr_household_members;
begin
  perform public.qadr_household_lock($1);
  select * into me from public.qadr_household_members x
   where x.household_id = $1 and x.user_id = uid and x.status = 'active' for update;
  if not found then raise exception 'You are not a member of this household.' using errcode = 'P0002'; end if;

  if me.role = 'owner' and not exists (
       select 1 from public.qadr_household_members x where x.household_id = $1 and x.id <> me.id
          and x.status = 'active' and x.role = 'owner')
     and exists (
       select 1 from public.qadr_household_members x where x.household_id = $1 and x.id <> me.id
          and x.status = 'active') then
    if $2 is null then
      raise exception 'Choose who takes over as owner before you leave.' using errcode = '22023'; end if;
    select * into heir from public.qadr_household_members x
     where x.id = $2 and x.household_id = $1 and x.status = 'active' and x.id <> me.id for update;
    if not found then raise exception 'That member can''t take over this household.' using errcode = '22023'; end if;
    perform set_config('qadr.rpc', 'on', true);
    update public.qadr_household_members x set role = 'owner' where x.id = heir.id;
  end if;

  perform public.qadr_household_release_member($1, uid);
  delete from public.qadr_household_members x where x.id = me.id;
  return jsonb_build_object('deleted', not exists (select 1 from public.qadr_households h where h.id = $1));
end $function$;

-- Remove another member or revoke a pending invite (owners only).
create or replace function public.qadr_household_remove_member(member_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); m public.qadr_household_members;
begin
  select * into m from public.qadr_household_members x where x.id = $1;
  if not found then return; end if;
  perform public.qadr_household_lock(m.household_id);
  select * into m from public.qadr_household_members x where x.id = $1 for update;
  if not found then return; end if;
  if m.user_id = uid then
    raise exception 'Use Leave household to remove yourself.' using errcode = '22023'; end if;
  if not exists (select 1 from public.qadr_household_members x where x.household_id = m.household_id and x.user_id = uid
                  and x.status = 'active' and x.role = 'owner') then
    raise exception 'Only household owners can remove members.' using errcode = '42501'; end if;
  perform public.qadr_household_release_member(m.household_id, m.user_id);
  delete from public.qadr_household_members x where x.id = m.id;
end $function$;

create or replace function public.qadr_household_has_members(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_household_members m where m.household_id = hid)
$function$;

-- 6. Policies --------------------------------------------------------------------------

drop policy if exists "hh_select" on public.qadr_households;
drop policy if exists "hh_update" on public.qadr_households;
drop policy if exists "hh_delete" on public.qadr_households;
-- The creator clause covers INSERT ... RETURNING, before the owner row exists.
create policy "hh_select" on public.qadr_households for select to authenticated
  using (public.qadr_is_household_member(id)
         or (owner_id = (select auth.uid()) and not public.qadr_household_has_members(id)));
create policy "hh_update" on public.qadr_households for update to authenticated
  using (public.qadr_is_household_owner(id)) with check (public.qadr_is_household_owner(id));
create policy "hh_delete" on public.qadr_households for delete to authenticated
  using (public.qadr_is_household_owner(id));

-- Members can still delete their own row (plain leave from older app versions);
-- removing others goes through qadr_household_remove_member.
drop policy if exists "hm_delete" on public.qadr_household_members;
create policy "hm_delete" on public.qadr_household_members for delete to authenticated
  using (user_id = (select auth.uid()) or (status = 'pending' and public.qadr_is_household_owner(household_id)));

-- 7. Grants ------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_household_invite', 'qadr_household_join', 'qadr_household_set_role',
                               'qadr_household_leave', 'qadr_household_remove_member', 'qadr_household_has_members',
                               'qadr_household_keep_owner', 'qadr_household_release_member', 'qadr_household_lock') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    if r.proname in ('qadr_household_invite', 'qadr_household_join', 'qadr_household_set_role',
                     'qadr_household_leave', 'qadr_household_remove_member', 'qadr_household_has_members') then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
