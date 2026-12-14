-- Household v2, part 2: household-owned accounts and personal <-> household transfers.
--
-- * qadr_accounts.household_owned: the household owns the account. Access comes
--   only from membership, so the member who created it loses it when they leave,
--   and its history stays with the household.
-- * Shared-in accounts (household_id set, household_owned false) stay controlled
--   by the member who shared them; only that member can unshare them.
-- * A transfer is allowed when the user can edit both accounts, so money can move
--   between your private accounts and a joint account someone else created.
-- * A transaction is visible when you can see the account on either end, so a
--   deposit from your private account shows on the joint account for everyone.
--   Editing it still needs edit rights on both ends.
-- * Deleting an account or a login keeps other people's books straight: transfers
--   that cross into accounts that survive become one-sided income or expense.
-- * Deleting a login hands its household-owned accounts (and the entries it made
--   on them) to another member instead of deleting joint history.
--
-- Requires 20261210000000_household_roles.sql. Safe to re-run.

begin;

-- 1. Column -----------------------------------------------------------------------

alter table public.qadr_accounts
  add column if not exists household_owned boolean not null default false;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'qadr_accounts_household_owned_chk') then
    alter table public.qadr_accounts
      add constraint qadr_accounts_household_owned_chk check (not household_owned or household_id is not null);
  end if;
end $$;

-- 2. Access helpers --------------------------------------------------------------

create or replace function public.qadr_can_view_account(aid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
    and ((a.user_id = auth.uid() and not a.household_owned)
         or public.qadr_is_household_member(a.household_id)))
$function$;

create or replace function public.qadr_can_edit_account(aid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
    and ((a.user_id = auth.uid() and not a.household_owned)
         or public.qadr_is_household_editor(a.household_id)))
$function$;

-- Same rule for a given user (used by the transaction guard, which validates
-- new.user_id rather than whoever runs the statement).
create or replace function public.qadr_user_can_edit_account(uid uuid, aid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
    and ((a.user_id = uid and not a.household_owned)
         or (a.household_id is not null and exists (
               select 1 from public.qadr_household_members m
                where m.household_id = a.household_id and m.user_id = uid
                  and m.status = 'active' and m.role in ('owner', 'editor')))))
$function$;

create or replace function public.qadr_can_view_transaction(tid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_transactions t where t.id = tid
    and (public.qadr_can_view_account(t.account_id)
         or (t.to_account_id is not null and public.qadr_can_view_account(t.to_account_id))))
$function$;

create or replace function public.qadr_can_edit_transaction(tid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_transactions t where t.id = tid
    and public.qadr_can_edit_account(t.account_id)
    and (t.to_account_id is null or public.qadr_can_edit_account(t.to_account_id)))
$function$;

-- 3. Guards ------------------------------------------------------------------------

-- RPCs set qadr.rpc; they may move user_id (hand-over) where clients can't.
create or replace function public.qadr_touch()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(new) ? 'user_id' and (to_jsonb(new)->>'user_id') is distinct from (to_jsonb(old)->>'user_id')
       and tg_table_name <> 'qadr_household_members'
       and coalesce(current_setting('qadr.rpc', true), '') <> 'on'
       and not (tg_table_name = 'qadr_households' and (to_jsonb(new)->>'user_id') is null) then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.created := old.created;
  end if;
  new.updated := now();
  return new;
end $function$;

-- Who may change an account's household link.
create or replace function public.qadr_account_household_guard()
 returns trigger language plpgsql set search_path to ''
as $function$
begin
  if coalesce(current_setting('qadr.rpc', true), '') = 'on' or auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.household_owned is distinct from old.household_owned then
      raise exception 'Use Give to household to change who owns an account.' using errcode = '42501';
    end if;
    if old.household_owned and new.household_id is distinct from old.household_id then
      raise exception 'A household account can''t move to another household.' using errcode = '42501';
    end if;
    if not old.household_owned and new.household_id is distinct from old.household_id
       and old.user_id <> auth.uid() then
      raise exception 'Only the person who shared this account can unshare it.' using errcode = '42501';
    end if;
    if new.household_id is not null and new.household_id is distinct from old.household_id
       and not public.qadr_is_household_editor(new.household_id) then
      raise exception 'Join this household as an editor before sharing.' using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;

drop trigger if exists qadr_account_household_guard on public.qadr_accounts;
create trigger qadr_account_household_guard before update on public.qadr_accounts
  for each row execute function public.qadr_account_household_guard();

create or replace function public.qadr_transaction_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
-- On insert the author is the actor (policies pin user_id to auth.uid()). On update
-- the actor is whoever is editing, so editors keep control of joint history after
-- its author has left.
declare uid uuid := case when tg_op = 'UPDATE' then coalesce(auth.uid(), new.user_id) else new.user_id end;
begin
  if coalesce(current_setting('qadr.detaching', true), '') = 'on' then return new; end if;
  if not public.qadr_user_can_edit_account(uid, new.account_id) then
    raise exception 'Account must belong to the same user' using errcode = '23514';
  end if;
  if new.type = 'transfer' and (new.to_account_id is null or new.to_account_id = new.account_id or new.category_id is not null) then
    raise exception 'A transfer requires two different accounts and no category' using errcode = '23514';
  end if;
  if new.type <> 'transfer' and new.to_account_id is not null then
    raise exception 'Only a transfer has a receiving account' using errcode = '23514';
  end if;
  if new.to_account_id is not null and not public.qadr_user_can_edit_account(uid, new.to_account_id) then
    raise exception 'Receiving account must belong to the same user' using errcode = '23514';
  end if;
  if new.category_id is not null
     and (tg_op = 'INSERT' or new.category_id is distinct from old.category_id)
     and not exists (select 1 from public.qadr_categories c where c.id = new.category_id
      and (c.user_id = uid or (c.household_id is not null and exists (
        select 1 from public.qadr_household_members m
         where m.household_id = c.household_id and m.user_id = uid and m.status = 'active')))) then
    raise exception 'Category must belong to the same user' using errcode = '23514';
  end if;
  return new;
end $function$;

-- Before an account goes, keep other accounts' books right: a transfer into or
-- out of it becomes one-sided on the account that survives; anything else on it
-- (for example entries another member made on a shared account) goes with it.
create or replace function public.qadr_account_detach()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  perform set_config('qadr.detaching', 'on', true);
  update public.qadr_transactions t
     set type = 'expense', to_account_id = null, to_amount = null,
         payee = case when t.payee = '' then 'Transfer to ' || old.name else t.payee end
   where t.to_account_id = old.id and t.account_id <> old.id
     and exists (select 1 from public.qadr_accounts a where a.id = t.account_id);
  update public.qadr_transactions t
     set type = 'income', account_id = t.to_account_id, to_account_id = null,
         amount = coalesce(t.to_amount, t.amount), to_amount = null,
         payee = case when t.payee = '' then 'Transfer from ' || old.name else t.payee end
   where t.account_id = old.id and t.to_account_id is not null and t.to_account_id <> old.id;
  delete from public.qadr_transactions t where t.account_id = old.id;
  perform set_config('qadr.detaching', 'off', true);
  return old;
end $function$;

drop trigger if exists qadr_account_detach on public.qadr_accounts;
create trigger qadr_account_detach before delete on public.qadr_accounts
  for each row execute function public.qadr_account_detach();

-- A household that goes away hands its accounts to the person ending it
-- (or back to whoever created them).
create or replace function public.qadr_household_before_delete()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare heir uuid := auth.uid();
begin
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_accounts a
     set household_owned = false, household_id = null,
         user_id = case when heir is not null and exists (select 1 from auth.users u where u.id = heir) then heir else a.user_id end
   where a.household_id = old.id and a.household_owned;
  return old;
end $function$;

drop trigger if exists qadr_household_before_delete on public.qadr_households;
create trigger qadr_household_before_delete before delete on public.qadr_households
  for each row execute function public.qadr_household_before_delete();

-- Leaving: shared-in accounts go back; household-owned accounts stay.
create or replace function public.qadr_household_release_member(hid uuid, member_uid uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if hid is null or member_uid is null then return; end if;
  update public.qadr_accounts set household_id = null
   where household_id = hid and user_id = member_uid and not household_owned;
  update public.qadr_budgets set household_id = null where household_id = hid and user_id = member_uid;
end $function$;

-- A login being deleted: household-owned accounts it created, and the entries it
-- made on any surviving household account, move to another active member.
-- Transfers from its private accounts into a joint account become income there.
create or replace function public.qadr_household_handover()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare a record; heir uuid;
begin
  perform set_config('qadr.rpc', 'on', true);
  perform set_config('qadr.detaching', 'on', true);
  for a in select x.id, x.household_id, x.household_owned, x.user_id from public.qadr_accounts x
            where x.household_id is not null
              and (x.household_owned or x.user_id <> old.id) loop
    select m.user_id into heir from public.qadr_household_members m
     where m.household_id = a.household_id and m.status = 'active' and m.user_id is not null and m.user_id <> old.id
     order by case m.role when 'owner' then 0 when 'editor' then 1 else 2 end, coalesce(m.joined_at, m.created)
     limit 1;
    continue when heir is null;
    if a.household_owned and a.user_id = old.id then
      update public.qadr_accounts set user_id = heir where id = a.id;
    end if;
    -- Transfers from the leaver's own private accounts into this one: keep them as income.
    update public.qadr_transactions t
       set type = 'income', account_id = t.to_account_id, to_account_id = null,
           amount = coalesce(t.to_amount, t.amount), to_amount = null, user_id = heir,
           payee = case when t.payee = '' then 'Transfer from a former member' else t.payee end
     where t.user_id = old.id and t.to_account_id = a.id
       and exists (select 1 from public.qadr_accounts s where s.id = t.account_id and s.user_id = old.id and not s.household_owned);
    -- Transfers out of this account into the leaver's private accounts: keep them as expense.
    update public.qadr_transactions t
       set type = 'expense', to_account_id = null, to_amount = null, user_id = heir,
           payee = case when t.payee = '' then 'Transfer to a former member' else t.payee end
     where t.user_id = old.id and t.account_id = a.id
       and exists (select 1 from public.qadr_accounts s where s.id = t.to_account_id and s.user_id = old.id and not s.household_owned);
    -- Everything else they entered on this account.
    update public.qadr_transactions t set user_id = heir
     where t.user_id = old.id and t.account_id = a.id;
  end loop;
  -- Categories of theirs that surviving entries still use (joint history, or a
  -- shared category others picked) go to whoever holds those entries and stay
  -- with the household, instead of cascading away and blocking the delete.
  update public.qadr_categories c
     set user_id = k.heir, household_id = coalesce(c.household_id, k.household_id)
    from (select distinct on (t.category_id) t.category_id, t.user_id as heir, x.household_id
            from public.qadr_transactions t
            join public.qadr_accounts x on x.id = t.account_id
           where t.user_id <> old.id
             and t.category_id in (select y.id from public.qadr_categories y where y.user_id = old.id)
           order by t.category_id, (x.household_id is null), t.date desc) k
   where c.id = k.category_id;
  perform set_config('qadr.detaching', 'off', true);
  return old;
end $function$;

drop trigger if exists qadr_household_handover on auth.users;
create trigger qadr_household_handover before delete on auth.users
  for each row execute function public.qadr_household_handover();

-- 4. RPCs ----------------------------------------------------------------------------

-- Hand a shared-in account to the household. One-way unless an owner gives it back.
create or replace function public.qadr_account_give_to_household(account_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); a public.qadr_accounts;
begin
  select * into a from public.qadr_accounts x where x.id = $1 for update;
  if not found or a.user_id <> uid or a.household_owned then
    raise exception 'Only the person who shared this account can give it to the household.' using errcode = '42501'; end if;
  if a.household_id is null then
    raise exception 'Share the account with a household first.' using errcode = '22023'; end if;
  perform public.qadr_check_can_share(uid, a.household_id);
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_accounts x set household_owned = true where x.id = a.id returning * into a;
  return to_jsonb(a);
end $function$;

-- An owner gives a household account to one member, who then holds it as a
-- shared-in account (still visible to the household until they unshare it).
create or replace function public.qadr_account_return_to_member(account_id uuid, member_id uuid)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); a public.qadr_accounts; m public.qadr_household_members;
begin
  select * into a from public.qadr_accounts x where x.id = $1 for update;
  if not found or not a.household_owned or not public.qadr_is_household_owner(a.household_id) then
    raise exception 'Only household owners can give a household account to a member.' using errcode = '42501'; end if;
  select * into m from public.qadr_household_members x
   where x.id = $2 and x.household_id = a.household_id and x.status = 'active' and x.user_id is not null;
  if not found then raise exception 'That person isn''t an active member.' using errcode = '22023'; end if;
  perform set_config('qadr.rpc', 'on', true);
  update public.qadr_accounts x set household_owned = false, user_id = m.user_id
   where x.id = a.id returning * into a;
  return to_jsonb(a);
end $function$;

-- Sharing: a household-owned account can't be re-homed this way.
create or replace function public.qadr_share_account(account_id uuid, household_id uuid default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); a public.qadr_accounts;
begin
  select * into a from public.qadr_accounts x where x.id = $1 for update;
  if not found or a.user_id <> uid or a.household_owned then
    raise exception 'This record belongs to another user.' using errcode = '42501'; end if;
  perform public.qadr_check_can_share(uid, $2);
  if $2 is not null then
    perform public.qadr_share_categories(uid, $2, array(
      select t.category_id from public.qadr_transactions t where t.account_id = a.id and t.category_id is not null
      union
      select (s->>'category_id')::uuid from public.qadr_transactions t, jsonb_array_elements(case when jsonb_typeof(t.splits)='array' then t.splits else '[]' end) s
      where t.account_id = a.id and coalesce(s->>'category_id','') <> ''));
  end if;
  update public.qadr_accounts x set household_id = $2 where x.id = a.id returning * into a;
  return to_jsonb(a);
end $function$;

-- 5. Policies ---------------------------------------------------------------------------

drop policy if exists "shared_select" on public.qadr_accounts;
drop policy if exists "shared_update" on public.qadr_accounts;
drop policy if exists "shared_delete" on public.qadr_accounts;
drop policy if exists "shared_insert" on public.qadr_accounts;
create policy "shared_select" on public.qadr_accounts for select to authenticated
  using ((user_id = (select auth.uid()) and not household_owned) or public.qadr_is_household_member(household_id));
create policy "shared_insert" on public.qadr_accounts for insert to authenticated
  with check (user_id = (select auth.uid())
              and ((household_id is null and not household_owned) or public.qadr_is_household_editor(household_id)));
create policy "shared_update" on public.qadr_accounts for update to authenticated
  using ((user_id = (select auth.uid()) and not household_owned) or public.qadr_is_household_editor(household_id))
  with check ((user_id = (select auth.uid()) and not household_owned)
              or public.qadr_is_household_editor(household_id));
create policy "shared_delete" on public.qadr_accounts for delete to authenticated
  using ((user_id = (select auth.uid()) and not household_owned)
         or (household_owned and public.qadr_is_household_owner(household_id)));

drop policy if exists "tx_select" on public.qadr_transactions;
drop policy if exists "tx_update" on public.qadr_transactions;
drop policy if exists "tx_delete" on public.qadr_transactions;
create policy "tx_select" on public.qadr_transactions for select to authenticated
  using (public.qadr_can_view_account(account_id)
         or (to_account_id is not null and public.qadr_can_view_account(to_account_id)));
create policy "tx_update" on public.qadr_transactions for update to authenticated
  using (public.qadr_can_edit_account(account_id)
         and (to_account_id is null or public.qadr_can_edit_account(to_account_id)))
  with check (public.qadr_can_edit_account(account_id)
         and (to_account_id is null or public.qadr_can_edit_account(to_account_id)));
create policy "tx_delete" on public.qadr_transactions for delete to authenticated
  using (public.qadr_can_edit_account(account_id)
         and (to_account_id is null or public.qadr_can_edit_account(to_account_id)));

-- 6. Grants ------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_user_can_edit_account', 'qadr_account_household_guard', 'qadr_account_detach',
                               'qadr_household_before_delete', 'qadr_household_handover',
                               'qadr_account_give_to_household', 'qadr_account_return_to_member',
                               'qadr_share_account', 'qadr_household_release_member',
                               'qadr_can_view_account', 'qadr_can_edit_account',
                               'qadr_can_view_transaction', 'qadr_can_edit_transaction') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    if r.proname in ('qadr_account_give_to_household', 'qadr_account_return_to_member', 'qadr_share_account',
                     'qadr_can_view_account', 'qadr_can_edit_account',
                     'qadr_can_view_transaction', 'qadr_can_edit_transaction') then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
