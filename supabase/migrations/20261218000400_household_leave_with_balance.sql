-- Money owed when someone leaves a household.
--
-- Leaving, or being removed, no longer drops an open balance silently:
--   * qadr_household_leave and qadr_household_remove_member refuse while the
--     person still owes or is owed money, unless keep_balance is true.
--   * Every departure is recorded in qadr_household_departures with the
--     person's position at that moment (per currency and in the household
--     currency), so the others can see who left and what was open.
--   * Settling up works with a former member who still has a balance.
--   * A member can no longer delete their own active membership row
--     directly (which skipped releasing their accounts and budgets); only
--     a pending invite can be deleted that way. Leaving goes through
--     qadr_household_leave.
--
-- Needs 20261218000300_household_balances.sql. Safe to re-run.

begin;

create table if not exists public.qadr_household_departures (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  member_email text,
  role text,
  reason text not null check (reason in ('left', 'removed')),
  currency text not null,
  total bigint not null default 0,
  by_currency jsonb not null default '{}'::jsonb,
  missing jsonb not null default '[]'::jsonb,
  left_at timestamptz not null default now()
);
create index if not exists qadr_household_departures_household
  on public.qadr_household_departures (household_id, left_at desc);

alter table public.qadr_household_departures enable row level security;
drop policy if exists "hd_select" on public.qadr_household_departures;
create policy "hd_select" on public.qadr_household_departures for select to authenticated
  using (user_id = (select auth.uid()) or public.qadr_is_household_member(household_id));
revoke all on public.qadr_household_departures from anon, authenticated;
grant select on public.qadr_household_departures to authenticated;

-- One person's position in a household (null when nothing is open).
create or replace function public.qadr_household_open_balance(hid uuid, member_uid uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select p
    from jsonb_array_elements(public.qadr_household_balances_internal(hid)->'people') p
   where p->>'user_id' = member_uid::text
     and exists (select 1 from jsonb_each_text(p->'by_currency') c where c.value::numeric <> 0)
$function$;

create or replace function public.qadr_household_record_departure(
  hid uuid, m public.qadr_household_members, why text, final jsonb)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.qadr_household_departures
    (household_id, user_id, member_email, role, reason, currency, total, by_currency, missing)
  select hid, m.user_id, m.member_email, m.role, why, h.currency,
         coalesce((final->>'total')::bigint, 0),
         coalesce(final->'by_currency', '{}'::jsonb),
         coalesce(final->'missing', '[]'::jsonb)
    from public.qadr_households h where h.id = hid;
end $function$;

-- Leave a household. The last owner names a successor when others remain.
-- With an open balance it refuses unless keep_balance is true.
-- Returns {"deleted": true} when the household had nobody else and was removed.
drop function if exists public.qadr_household_leave(uuid, uuid);
create or replace function public.qadr_household_leave(
  household_id uuid, successor_member_id uuid default null, keep_balance boolean default false)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); me public.qadr_household_members;
        heir public.qadr_household_members; open jsonb; others boolean;
begin
  perform public.qadr_household_lock($1);
  select * into me from public.qadr_household_members x
   where x.household_id = $1 and x.user_id = uid and x.status = 'active' for update;
  if not found then raise exception 'You are not a member of this household.' using errcode = 'P0002'; end if;

  others := exists (select 1 from public.qadr_household_members x where x.household_id = $1
                     and x.id <> me.id and x.status = 'active');
  open := public.qadr_household_open_balance($1, uid);
  -- Nobody would be left to settle with, so a last member can always leave.
  if open is not null and others and not coalesce(keep_balance, false) then
    raise exception 'You still have an open balance in this household. Settle up first, or leave and keep the balance on record.'
      using errcode = '22023', hint = 'open_balance';
  end if;

  if me.role = 'owner' and others and not exists (
       select 1 from public.qadr_household_members x where x.household_id = $1 and x.id <> me.id
          and x.status = 'active' and x.role = 'owner') then
    if $2 is null then
      raise exception 'Choose who takes over as owner before you leave.' using errcode = '22023'; end if;
    select * into heir from public.qadr_household_members x
     where x.id = $2 and x.household_id = $1 and x.status = 'active' and x.id <> me.id for update;
    if not found then raise exception 'That member can''t take over this household.' using errcode = '22023'; end if;
    perform set_config('qadr.rpc', 'on', true);
    update public.qadr_household_members x set role = 'owner' where x.id = heir.id;
  end if;

  if others then
    perform public.qadr_household_record_departure($1, me, 'left', open);
  end if;
  perform public.qadr_household_release_member($1, uid);
  delete from public.qadr_household_members x where x.id = me.id;
  return jsonb_build_object('deleted', not exists (select 1 from public.qadr_households h where h.id = $1));
end $function$;

-- Remove another member or revoke a pending invite (owners only). Removing
-- someone with an open balance needs keep_balance.
drop function if exists public.qadr_household_remove_member(uuid);
create or replace function public.qadr_household_remove_member(member_id uuid, keep_balance boolean default false)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); m public.qadr_household_members; open jsonb;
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
  if m.status = 'active' and m.user_id is not null then
    open := public.qadr_household_open_balance(m.household_id, m.user_id);
    if open is not null and not coalesce(keep_balance, false) then
      raise exception 'This member still has an open balance. Settle up first, or remove them and keep the balance on record.'
        using errcode = '22023', hint = 'open_balance';
    end if;
    perform public.qadr_household_record_departure(m.household_id, m, 'removed', open);
  end if;
  perform public.qadr_household_release_member(m.household_id, m.user_id);
  delete from public.qadr_household_members x where x.id = m.id;
end $function$;

-- Someone you can settle with: an active member, or a former member who
-- still has an open balance here.
create or replace function public.qadr_household_can_settle_with(hid uuid, member_uid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_household_members m
                  where m.household_id = hid and m.user_id = member_uid and m.status = 'active')
      or public.qadr_household_open_balance(hid, member_uid) is not null
$function$;

create or replace function public.qadr_household_settle(
  household_id uuid, amount bigint, to_user uuid default null, from_user uuid default null,
  for_account_id uuid default null, from_account_id uuid default null, to_account_id uuid default null,
  settle_date date default current_date, note text default '', currency text default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); h public.qadr_households; s public.qadr_household_settlements;
        tx_id uuid; recipient uuid; payer uuid; cur text;
begin
  select * into h from public.qadr_households x where x.id = $1;
  if not found or not public.qadr_is_household_editor(h.id) then
    raise exception 'Only household owners and editors can settle up.' using errcode = '42501'; end if;
  if amount is null or amount <= 0 then
    raise exception 'Enter an amount to settle.' using errcode = '22023'; end if;
  if h.settle_mode = 'split' then
    payer := coalesce(from_user, uid);
    recipient := to_user;
    if recipient is null or recipient = payer then
      raise exception 'Pick who is being paid.' using errcode = '22023'; end if;
  else
    payer := null;
    recipient := coalesce(to_user, uid);
  end if;
  if recipient is not null and not public.qadr_household_can_settle_with(h.id, recipient) then
    raise exception 'That person isn''t a member and has nothing left to settle.' using errcode = '22023'; end if;
  if payer is not null and not public.qadr_household_can_settle_with(h.id, payer) then
    raise exception 'That person isn''t a member and has nothing left to settle.' using errcode = '22023'; end if;
  if from_account_id is not null or to_account_id is not null then
    if from_account_id is null or to_account_id is null then
      raise exception 'Pick both accounts for the transfer.' using errcode = '22023'; end if;
    if h.settle_mode = 'reimburse' and not exists (select 1 from public.qadr_accounts a
        where a.id = from_account_id and a.household_id = h.id) then
      raise exception 'Pay back from one of the household''s accounts.' using errcode = '22023'; end if;
    -- The transfer moves the settled amount as is, so both accounts must hold its currency.
    cur := coalesce($10, h.currency);
    if exists (select 1 from public.qadr_accounts a
        where a.id in ($6, $7) and a.currency <> cur) then
      raise exception 'Both accounts must be in %.', cur using errcode = '22023'; end if;
    -- Inserted as you: the transaction guard checks you can use both accounts.
    insert into public.qadr_transactions (user_id, type, amount, account_id, to_account_id, date, payee, notes)
    values (uid, 'transfer', amount, from_account_id, to_account_id, settle_date,
            'Settle up: ' || h.name, coalesce(note, ''))
    returning id into tx_id;
  end if;
  insert into public.qadr_household_settlements
    (household_id, created_by, from_user, to_user, for_account_id, amount, currency, date, transaction_id, note)
  values (h.id, uid, payer, recipient, for_account_id, amount, coalesce(currency, h.currency),
          settle_date, tx_id, coalesce(note, ''))
  returning * into s;
  return to_jsonb(s);
end $function$;

-- Only a pending invite can be deleted directly; leaving uses qadr_household_leave.
drop policy if exists "hm_delete" on public.qadr_household_members;
create policy "hm_delete" on public.qadr_household_members for delete to authenticated
  using (status = 'pending'
         and (user_id = (select auth.uid()) or public.qadr_is_household_owner(household_id)));

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_household_open_balance', 'qadr_household_record_departure',
                               'qadr_household_can_settle_with', 'qadr_household_leave',
                               'qadr_household_remove_member', 'qadr_household_settle') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname in ('qadr_household_leave', 'qadr_household_remove_member', 'qadr_household_settle') then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
