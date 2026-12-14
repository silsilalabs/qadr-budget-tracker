-- Settle-up and shared account rules.
--
-- Shared-in personal accounts:
--   A personal account that someone shares with a household is now
--   read-only for the other members. Only its owner adds or changes its
--   transactions. Accounts the household owns stay editable by owners and
--   editors. So a settle-up transfer can only move money between the
--   settler's own accounts and the household's own accounts.
--
-- Settle-ups (qadr_household_settle):
--   * In split mode you record what you paid. Owners can record a payment
--     for someone else, with a note saying why.
--   * "For account" must be one of this household's accounts, or one that
--     paid for a shared expense here.
--   * The currency must be the household's or one its expenses use.
--
-- Undoing a settle-up keeps the transfer it recorded, because the money may
-- really have moved. qadr_household_delete_settlement(id, remove_transfer)
-- removes the transfer too when asked.
--
-- Needs 20261218000400_household_leave_with_balance.sql. Safe to re-run.

begin;

create or replace function public.qadr_can_edit_account(aid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
    and ((a.user_id = auth.uid() and not a.household_owned)
         or (a.household_owned and public.qadr_is_household_editor(a.household_id))))
$function$;

create or replace function public.qadr_user_can_edit_account(uid uuid, aid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a where a.id = aid
    and ((a.user_id = uid and not a.household_owned)
         or (a.household_owned and exists (
               select 1 from public.qadr_household_members m
                where m.household_id = a.household_id and m.user_id = uid
                  and m.status = 'active' and m.role in ('owner', 'editor')))))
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
  cur := upper(coalesce($10, h.currency));
  if cur !~ '^[A-Z]{3}$' then
    raise exception 'Pick a currency for the settle-up.' using errcode = '22023'; end if;
  -- Only a currency the household actually uses.
  if cur <> h.currency and not exists (select 1 from public.qadr_household_expenses e
      where e.household_id = h.id and e.currency = cur) then
    raise exception 'Nothing in this household is in %.', cur using errcode = '22023'; end if;
  if h.settle_mode = 'split' then
    payer := coalesce(from_user, uid);
    -- Recording that someone else paid is for owners, and needs a reason.
    if payer <> uid then
      if not public.qadr_is_household_owner(h.id) then
        raise exception 'You can only record a settle-up you paid yourself.' using errcode = '42501'; end if;
      if coalesce(btrim(note), '') = '' then
        raise exception 'Add a note saying why you''re recording this for someone else.' using errcode = '22023'; end if;
    end if;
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
  -- "For" an account means one of this household's accounts, or one that paid
  -- for a shared expense here.
  if for_account_id is not null and not exists (select 1 from public.qadr_accounts a
        where a.id = for_account_id and a.household_id = h.id)
     and not exists (select 1 from public.qadr_household_expenses e
        where e.household_id = h.id and e.paid_from_account_id = for_account_id) then
    raise exception 'That account isn''t part of this household.' using errcode = '22023'; end if;
  if from_account_id is not null or to_account_id is not null then
    if from_account_id is null or to_account_id is null then
      raise exception 'Pick both accounts for the transfer.' using errcode = '22023'; end if;
    if h.settle_mode = 'reimburse' and not exists (select 1 from public.qadr_accounts a
        where a.id = from_account_id and a.household_id = h.id) then
      raise exception 'Pay back from one of the household''s accounts.' using errcode = '22023'; end if;
    -- The transfer moves the settled amount as is, so both accounts must hold its currency.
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
  values (h.id, uid, payer, recipient, for_account_id, amount, cur,
          settle_date, tx_id, coalesce(note, ''))
  returning * into s;
  return to_jsonb(s);
end $function$;

-- The transfer goes only when a settle-up is removed through
-- qadr_household_delete_settlement with remove_transfer.
create or replace function public.qadr_settlement_remove_transfer()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if old.transaction_id is not null
     and coalesce(current_setting('qadr.remove_settle_transfer', true), '') = 'on' then
    delete from public.qadr_transactions t where t.id = old.transaction_id and t.type = 'transfer';
  end if;
  return old;
end $function$;

create or replace function public.qadr_household_delete_settlement(settlement_id uuid, remove_transfer boolean default false)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := public.qadr_uid(); s public.qadr_household_settlements;
begin
  select * into s from public.qadr_household_settlements x where x.id = $1 for update;
  if not found then return; end if;
  if s.created_by is distinct from uid or not public.qadr_is_household_member(s.household_id) then
    raise exception 'Only the person who recorded a settle-up can undo it.' using errcode = '42501'; end if;
  if coalesce(remove_transfer, false) and s.transaction_id is not null
     and not public.qadr_can_edit_transaction(s.transaction_id) then
    raise exception 'You can''t change the transfer this settle-up recorded.' using errcode = '42501'; end if;
  perform set_config('qadr.remove_settle_transfer', case when coalesce(remove_transfer, false) then 'on' else 'off' end, true);
  delete from public.qadr_household_settlements x where x.id = s.id;
  perform set_config('qadr.remove_settle_transfer', 'off', true);
end $function$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_can_edit_account', 'qadr_user_can_edit_account', 'qadr_household_settle',
                               'qadr_settlement_remove_transfer', 'qadr_household_delete_settlement') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname in ('qadr_household_settle', 'qadr_household_delete_settlement', 'qadr_can_edit_account') then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
