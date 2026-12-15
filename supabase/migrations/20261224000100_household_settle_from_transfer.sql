-- Count a transfer you already have as a household settle-up.
--
-- A settle-up made on the household screen records its own transfer. Money
-- often moves some other way first (a monthly payment from the household's
-- account into a member's card), and that transfer is already in Activity.
-- qadr_household_settle_from_transfer(household, transaction, amount, to_user,
-- for_account, note) links that transfer to a new settle-up instead:
--
-- * "Household pays back": the transfer must come out of one of the
--   household's accounts and go into an account that isn't the household's
--   own. It pays back whoever you name (you by default).
-- * "Split between members": the transfer is a payment you made to the member
--   you name.
-- * The amount defaults to what's left of the transfer and can be less. One
--   transfer counts at most once per household, and never for more than its
--   amount across households.
-- * The settle-up takes the transfer's date and its paying account's currency.
--
-- Such settle-ups are marked linked_transfer. Undoing one only unlinks it: the
-- transfer was there before and stays. Deleting the transfer removes the
-- settle-up it backed, so the balance goes back up. Activity rows for them
-- carry "linked": true.
--
-- Needs 20261218001000_household_activity.sql. Safe to re-run.

begin;

alter table public.qadr_household_settlements
  add column if not exists linked_transfer boolean not null default false;

-- One settle-up per transfer and household.
create unique index if not exists qadr_household_settlements_tx_once_idx
  on public.qadr_household_settlements (household_id, transaction_id)
  where transaction_id is not null;

create or replace function public.qadr_household_settle_from_transfer(
  p_household_id uuid, p_transaction_id uuid, p_amount bigint default null,
  p_to_user uuid default null, p_for_account_id uuid default null, p_note text default '')
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); h public.qadr_households; t public.qadr_transactions;
        fa public.qadr_accounts; ta public.qadr_accounts; s public.qadr_household_settlements;
        cur text; used bigint; amt bigint; payer uuid; recipient uuid;
begin
  select * into h from public.qadr_households x where x.id = p_household_id;
  if not found or not public.qadr_is_household_editor(h.id) then
    raise exception 'Only household owners and editors can settle up.' using errcode = '42501'; end if;
  select * into t from public.qadr_transactions x where x.id = p_transaction_id for update;
  if not found or t.type <> 'transfer' or t.to_account_id is null
     or not public.qadr_can_edit_transaction(t.id) then
    raise exception 'Pick one of your transfers.' using errcode = '42501'; end if;
  select * into fa from public.qadr_accounts a where a.id = t.account_id;
  select * into ta from public.qadr_accounts a where a.id = t.to_account_id;

  cur := upper(coalesce(nullif(fa.currency, ''), 'AED'));
  if cur <> h.currency and not exists (select 1 from public.qadr_household_expenses e
      where e.household_id = h.id and e.currency = cur) then
    raise exception 'Nothing in this household is in %.', cur using errcode = '22023'; end if;

  if exists (select 1 from public.qadr_household_settlements x
             where x.household_id = h.id and x.transaction_id = t.id) then
    raise exception 'This transfer already counts as a settle-up here.' using errcode = '23505'; end if;
  select coalesce(sum(x.amount), 0) into used from public.qadr_household_settlements x
   where x.transaction_id = t.id;
  amt := coalesce(p_amount, t.amount - used);
  if amt is null or amt <= 0 then
    raise exception 'Enter an amount to settle.' using errcode = '22023'; end if;
  if used + amt > t.amount then
    raise exception 'That''s more than is left on this transfer.' using errcode = '22023'; end if;

  if h.settle_mode = 'split' then
    payer := uid;
    recipient := p_to_user;
    if recipient is null or recipient = payer then
      raise exception 'Pick who is being paid.' using errcode = '22023'; end if;
  else
    if fa.household_id is distinct from h.id then
      raise exception 'Pick a transfer out of one of the household''s accounts.' using errcode = '22023'; end if;
    if ta.household_owned and ta.household_id = h.id then
      raise exception 'Money moving between the household''s own accounts doesn''t pay anyone back.' using errcode = '22023'; end if;
    payer := null;
    recipient := coalesce(p_to_user, uid);
  end if;
  if not public.qadr_household_can_settle_with(h.id, recipient) then
    raise exception 'That person isn''t a member and has nothing left to settle.' using errcode = '22023'; end if;
  if payer is not null and not public.qadr_household_can_settle_with(h.id, payer) then
    raise exception 'That person isn''t a member and has nothing left to settle.' using errcode = '22023'; end if;
  if p_for_account_id is not null and not exists (select 1 from public.qadr_accounts a
        where a.id = p_for_account_id and a.household_id = h.id)
     and not exists (select 1 from public.qadr_household_expenses e
        where e.household_id = h.id and e.paid_from_account_id = p_for_account_id) then
    raise exception 'That account isn''t part of this household.' using errcode = '22023'; end if;

  insert into public.qadr_household_settlements
    (household_id, created_by, from_user, to_user, for_account_id, amount, currency, date,
     transaction_id, note, linked_transfer)
  values (h.id, uid, payer, recipient, p_for_account_id, amt, cur, t.date,
          t.id, coalesce(p_note, ''), true)
  returning * into s;
  return to_jsonb(s);
end $function$;

-- Undoing a linked settle-up never removes the transfer: it was there first.
create or replace function public.qadr_household_delete_settlement(settlement_id uuid, remove_transfer boolean default false)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); s public.qadr_household_settlements; drop_tx boolean;
begin
  select * into s from public.qadr_household_settlements x where x.id = $1 for update;
  if not found then return; end if;
  if s.created_by is distinct from uid or not public.qadr_is_household_member(s.household_id) then
    raise exception 'Only the person who recorded a settle-up can undo it.' using errcode = '42501'; end if;
  drop_tx := coalesce(remove_transfer, false) and not s.linked_transfer;
  if drop_tx and s.transaction_id is not null
     and not public.qadr_can_edit_transaction(s.transaction_id) then
    raise exception 'You can''t change the transfer this settle-up recorded.' using errcode = '42501'; end if;
  perform set_config('qadr.remove_settle_transfer', case when drop_tx then 'on' else 'off' end, true);
  delete from public.qadr_household_settlements x where x.id = s.id;
  perform set_config('qadr.remove_settle_transfer', 'off', true);
end $function$;

-- A deleted transfer takes the settle-ups linked to it along, so a balance
-- never rests on money that's no longer recorded.
create or replace function public.qadr_transaction_drop_linked_settlements()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if old.type = 'transfer' then
    delete from public.qadr_household_settlements s
     where s.transaction_id = old.id and s.linked_transfer;
  end if;
  return old;
end $function$;

drop trigger if exists qadr_transaction_drop_linked_settlements on public.qadr_transactions;
create trigger qadr_transaction_drop_linked_settlements before delete on public.qadr_transactions
  for each row execute function public.qadr_transaction_drop_linked_settlements();

-- Editing a linked transfer keeps its settle-ups true to it. Moving it to
-- other accounts or making it something other than a transfer means it's no
-- longer that payment, so the links go (as on delete). A new date carries
-- over. The amount can't drop below what's already counted: unlink first.
create or replace function public.qadr_transaction_keep_linked_settlements()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare counted bigint;
begin
  if old.type <> 'transfer' then
    return new;
  end if;
  if new.type is distinct from old.type
     or new.account_id is distinct from old.account_id
     or new.to_account_id is distinct from old.to_account_id then
    delete from public.qadr_household_settlements s
     where s.transaction_id = old.id and s.linked_transfer;
    return new;
  end if;
  select coalesce(sum(s.amount), 0) into counted
    from public.qadr_household_settlements s
   where s.transaction_id = old.id and s.linked_transfer;
  if counted = 0 then
    return new;
  end if;
  if new.amount < counted then
    raise exception 'This transfer counts as a household settle-up for more than the new amount. Unlink it first.'
      using errcode = 'check_violation';
  end if;
  if new.date is distinct from old.date then
    update public.qadr_household_settlements s set date = new.date
     where s.transaction_id = old.id and s.linked_transfer;
  end if;
  return new;
end $function$;

drop trigger if exists qadr_transaction_keep_linked_settlements on public.qadr_transactions;
create trigger qadr_transaction_keep_linked_settlements before update on public.qadr_transactions
  for each row execute function public.qadr_transaction_keep_linked_settlements();

create or replace function public.qadr_household_activity_from_settlement()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  perform public.qadr_household_log(new.household_id, coalesce(new.created_by, auth.uid()), 'settled', new.id,
    jsonb_build_object('from_user', new.from_user, 'to_user', new.to_user,
                       'amount', new.amount, 'currency', new.currency, 'date', new.date,
                       'linked', new.linked_transfer));
  return null;
end $function$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_household_settle_from_transfer', 'qadr_household_delete_settlement',
                               'qadr_transaction_drop_linked_settlements',
                             'qadr_transaction_keep_linked_settlements',
                               'qadr_household_activity_from_settlement') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname in ('qadr_household_settle_from_transfer', 'qadr_household_delete_settlement') then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
