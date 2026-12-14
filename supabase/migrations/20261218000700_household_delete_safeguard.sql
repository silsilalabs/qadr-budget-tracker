-- Safeguards before a household is deleted for everyone.
--
-- * While anyone else is still a member, a plain DELETE of the household is
--   refused. qadr_household_delete(household_id, confirm_name)
--   takes the household's name, typed out.
-- * With more than one owner, every owner has to ask (each types the name).
--   Each ask is kept in qadr_household_delete_requests for 7 days, and the
--   household goes once all current owners have asked.
-- * A household with nobody else in it can still be deleted directly.
--
-- Safe to re-run.

begin;

create table if not exists public.qadr_household_delete_requests (
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created timestamptz not null default now(),
  primary key (household_id, user_id)
);
alter table public.qadr_household_delete_requests enable row level security;
drop policy if exists "hdr_select" on public.qadr_household_delete_requests;
create policy "hdr_select" on public.qadr_household_delete_requests for select to authenticated
  using (public.qadr_is_household_member(household_id));
revoke all on public.qadr_household_delete_requests from anon, authenticated;
grant select on public.qadr_household_delete_requests to authenticated;

create or replace function public.qadr_household_has_others(hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_household_members m
                  where m.household_id = hid and m.status = 'active'
                    and m.user_id is distinct from auth.uid())
$function$;

-- A trigger rather than a policy, so older apps get a clear message instead
-- of a delete that silently does nothing.
create or replace function public.qadr_household_delete_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if coalesce(current_setting('qadr.household_delete', true), '') = 'on' or auth.uid() is null then
    return old;
  end if;
  if public.qadr_household_has_others(old.id) then
    raise exception 'Other people are still in this household. Type its name to delete it.' using errcode = '42501';
  end if;
  return old;
end $function$;

drop trigger if exists qadr_household_delete_guard on public.qadr_households;
create trigger qadr_household_delete_guard before delete on public.qadr_households
  for each row execute function public.qadr_household_delete_guard();

-- Returns {"deleted": true} or {"deleted": false, "waiting_for": [owner user ids]}.
create or replace function public.qadr_household_delete(household_id uuid, confirm_name text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); h public.qadr_households; waiting jsonb;
begin
  -- Take the lock before reading anything, so a role change or another
  -- delete running at the same time can't slip in between the checks.
  perform public.qadr_household_lock($1);
  select * into h from public.qadr_households x where x.id = $1;
  if not found or not public.qadr_is_household_owner(h.id) then
    raise exception 'Only household owners can delete it.' using errcode = '42501'; end if;
  if lower(btrim(coalesce(confirm_name, ''))) <> lower(btrim(h.name)) then
    raise exception 'Type the household''s name to delete it.' using errcode = '22023'; end if;

  delete from public.qadr_household_delete_requests r
   where r.household_id = h.id and r.created < now() - interval '7 days';
  insert into public.qadr_household_delete_requests (household_id, user_id) values (h.id, uid)
    on conflict on constraint qadr_household_delete_requests_pkey do update set created = now();

  select coalesce(jsonb_agg(m.user_id order by m.joined_at, m.id), '[]'::jsonb) into waiting
    from public.qadr_household_members m
   where m.household_id = h.id and m.status = 'active' and m.role = 'owner' and m.user_id is not null
     and not exists (select 1 from public.qadr_household_delete_requests r
                      where r.household_id = h.id and r.user_id = m.user_id);
  if jsonb_array_length(waiting) > 0 then
    return jsonb_build_object('deleted', false, 'waiting_for', waiting);
  end if;
  perform set_config('qadr.household_delete', 'on', true);
  delete from public.qadr_households x where x.id = h.id;
  perform set_config('qadr.household_delete', 'off', true);
  return jsonb_build_object('deleted', true);
end $function$;

create or replace function public.qadr_household_cancel_delete(household_id uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  delete from public.qadr_household_delete_requests r
   where r.household_id = $1 and r.user_id = public.qadr_uid();
end $function$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_household_has_others', 'qadr_household_delete_guard',
                               'qadr_household_delete', 'qadr_household_cancel_delete') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname in ('qadr_household_delete', 'qadr_household_cancel_delete') then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
