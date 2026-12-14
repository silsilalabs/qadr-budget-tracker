-- Household v2, part 3: shared expenses.
--
-- * A personal expense can carry a household share (qadr_transactions.share_household_id
--   and share_amount). A trigger keeps one row in qadr_household_expenses per shared
--   transaction. The household sees only that row: date, payee, the shared amount and
--   currency, a household category, who paid, and (only if the paying account's
--   "show name" switch is on) which account paid. Never the account's balance, the
--   full amount or the member's other spending.
-- * A personal category can share automatically ("always", a household, a
--   percentage, optionally only on some accounts).
-- * qadr_household_settlements records settle-ups: in "reimburse" mode the household
--   pays the member back (usually with a transfer from a joint account), in "split"
--   mode one member pays another.
-- * qadr_accounts.share_name_with_household: show this account's name on shared expenses.
--
-- Requires 20261210000100_household_accounts.sql. Safe to re-run.

begin;

-- 1. Columns -----------------------------------------------------------------------------

alter table public.qadr_households
  add column if not exists currency text not null default 'AED',
  add column if not exists settle_mode text not null default 'reimburse',
  add column if not exists split jsonb not null default '{}'::jsonb;
alter table public.qadr_households drop constraint if exists qadr_households_currency_chk;
alter table public.qadr_households add constraint qadr_households_currency_chk check (currency ~ '^[A-Z]{3}$');
alter table public.qadr_households drop constraint if exists qadr_households_settle_mode_chk;
alter table public.qadr_households add constraint qadr_households_settle_mode_chk check (settle_mode in ('reimburse', 'split'));

alter table public.qadr_transactions
  add column if not exists share_household_id uuid references public.qadr_households(id) on delete set null,
  add column if not exists share_amount bigint,
  -- Set when the person picked "Just me" on an expense in an "always share" category.
  add column if not exists share_opt_out boolean not null default false;
alter table public.qadr_transactions drop constraint if exists qadr_transactions_share_amount_chk;
alter table public.qadr_transactions add constraint qadr_transactions_share_amount_chk
  check (share_amount is null or share_amount > 0);

alter table public.qadr_accounts
  add column if not exists share_name_with_household boolean not null default false;

alter table public.qadr_categories
  add column if not exists share_mode text not null default 'never',
  add column if not exists share_household_id uuid references public.qadr_households(id) on delete set null,
  add column if not exists share_percent smallint not null default 100,
  add column if not exists share_account_ids jsonb not null default '[]'::jsonb;
alter table public.qadr_categories drop constraint if exists qadr_categories_share_chk;
alter table public.qadr_categories add constraint qadr_categories_share_chk
  check (share_mode in ('never', 'ask', 'always') and share_percent between 1 and 100);

-- Rules get a "share with household" action (used by a later app release).
alter table public.qadr_rules
  add column if not exists share_household_id uuid references public.qadr_households(id) on delete set null,
  add column if not exists share_percent smallint;
alter table public.qadr_rules drop constraint if exists qadr_rules_share_percent_chk;
alter table public.qadr_rules add constraint qadr_rules_share_percent_chk
  check (share_percent is null or share_percent between 1 and 100);

-- 2. Tables ------------------------------------------------------------------------------

create table if not exists public.qadr_household_expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  paid_by uuid references auth.users(id) on delete set null,
  transaction_id uuid references public.qadr_transactions(id) on delete set null,
  split_index int,
  date date not null,
  payee text not null default '',
  amount bigint not null check (amount > 0),
  currency text not null default 'AED',
  category_id uuid references public.qadr_categories(id) on delete set null,
  note text not null default '',
  paid_from_account_id uuid,
  paid_from_label text,
  status text not null default 'open' check (status in ('open', 'void')),
  created timestamptz not null default now(),
  updated timestamptz not null default now()
);
create unique index if not exists qadr_household_expenses_tx_idx
  on public.qadr_household_expenses (transaction_id, coalesce(split_index, -1));
create index if not exists qadr_household_expenses_household_idx
  on public.qadr_household_expenses (household_id, date desc);

create table if not exists public.qadr_household_settlements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  from_user uuid references auth.users(id) on delete set null,   -- null: the household paid
  to_user uuid references auth.users(id) on delete set null,
  for_account_id uuid,                                           -- the paying account this settles, if any
  amount bigint not null check (amount > 0),
  currency text not null default 'AED',
  date date not null default current_date,
  transaction_id uuid references public.qadr_transactions(id) on delete set null,
  note text not null default '',
  created timestamptz not null default now()
);
create index if not exists qadr_household_settlements_household_idx
  on public.qadr_household_settlements (household_id, date desc);

alter table public.qadr_household_expenses enable row level security;
alter table public.qadr_household_settlements enable row level security;

drop policy if exists "hx_select" on public.qadr_household_expenses;
create policy "hx_select" on public.qadr_household_expenses for select to authenticated
  using (public.qadr_is_household_member(household_id));
drop policy if exists "hs_select" on public.qadr_household_settlements;
create policy "hs_select" on public.qadr_household_settlements for select to authenticated
  using (public.qadr_is_household_member(household_id));
drop policy if exists "hs_delete" on public.qadr_household_settlements;
create policy "hs_delete" on public.qadr_household_settlements for delete to authenticated
  using (created_by = (select auth.uid()) and public.qadr_is_household_member(household_id));

grant select on public.qadr_household_expenses to authenticated;
grant select, delete on public.qadr_household_settlements to authenticated;
grant all on public.qadr_household_expenses, public.qadr_household_settlements to service_role;

-- 3. Transaction triggers ----------------------------------------------------------------------

-- Is this a personal account of uid that isn't already part of household hid?
create or replace function public.qadr_can_share_from_account(uid uuid, aid uuid, hid uuid)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.qadr_accounts a
                  where a.id = aid and a.user_id = uid and not a.household_owned
                    and a.household_id is distinct from hid)
     and exists (select 1 from public.qadr_household_members m
                  where m.household_id = hid and m.user_id = uid and m.status = 'active'
                    and m.role in ('owner', 'editor'));
$function$;

-- A category set to "always share" fills in the share on new expenses, and on
-- expenses moved into that category, unless the share was set by hand.
create or replace function public.qadr_tx_share_default()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare c public.qadr_categories;
begin
  if coalesce(current_setting('qadr.detaching', true), '') = 'on' then return new; end if;
  if new.type <> 'expense' or new.category_id is null or new.share_household_id is not null
     or new.share_opt_out then return new; end if;
  if tg_op = 'UPDATE' and new.category_id is not distinct from old.category_id then return new; end if;
  if tg_op = 'UPDATE' and old.share_household_id is not null then return new; end if;  -- unshared by hand
  select * into c from public.qadr_categories x where x.id = new.category_id;
  if not found or c.share_mode <> 'always' or c.share_household_id is null or c.user_id <> new.user_id then
    return new;
  end if;
  if jsonb_typeof(c.share_account_ids) = 'array' and jsonb_array_length(c.share_account_ids) > 0
     and not c.share_account_ids ? new.account_id::text then
    return new;
  end if;
  if not public.qadr_can_share_from_account(new.user_id, new.account_id, c.share_household_id) then return new; end if;
  new.share_household_id := c.share_household_id;
  new.share_amount := greatest(1, round(new.amount * c.share_percent / 100.0)::bigint);
  return new;
end $function$;

drop trigger if exists qadr_tx_share_default on public.qadr_transactions;
create trigger qadr_tx_share_default before insert or update on public.qadr_transactions
  for each row execute function public.qadr_tx_share_default();

-- Validates the share. Runs after qadr_tx_share_default (trigger names sort).
create or replace function public.qadr_tx_share_guard()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := case when tg_op = 'UPDATE' then coalesce(auth.uid(), new.user_id) else new.user_id end;
begin
  if coalesce(current_setting('qadr.detaching', true), '') = 'on' then return new; end if;
  if new.share_household_id is null then
    new.share_amount := null;
    return new;
  end if;
  if new.type <> 'expense' then
    raise exception 'Only an expense can be shared with a household' using errcode = '23514';
  end if;
  new.share_amount := coalesce(new.share_amount, new.amount);
  if new.share_amount > new.amount then
    raise exception 'The shared part can''t be more than the expense' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.share_household_id is not distinct from old.share_household_id
     and new.account_id is not distinct from old.account_id then
    return new;  -- an editor touching other fields keeps the existing share
  end if;
  if not public.qadr_can_share_from_account(uid, new.account_id, new.share_household_id) then
    raise exception 'Share from one of your own accounts with a household you can edit' using errcode = '42501';
  end if;
  return new;
end $function$;

drop trigger if exists qadr_tx_share_guard on public.qadr_transactions;
create trigger qadr_tx_share_guard before insert or update on public.qadr_transactions
  for each row execute function public.qadr_tx_share_guard();

-- Keeps qadr_household_expenses in step with the source transaction.
create or replace function public.qadr_tx_sync_household_expense()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare a public.qadr_accounts; c_id uuid;
begin
  if tg_op = 'DELETE' then
    update public.qadr_household_expenses set status = 'void', updated = now()
     where transaction_id = old.id and status <> 'void';
    return old;
  end if;
  if new.share_household_id is null or new.type <> 'expense' then
    if tg_op = 'UPDATE' then
      update public.qadr_household_expenses set status = 'void', updated = now()
       where transaction_id = new.id and status <> 'void';
    end if;
    return new;
  end if;
  select * into a from public.qadr_accounts x where x.id = new.account_id;
  -- Only a category that belongs to the household is shown to it.
  select x.id into c_id from public.qadr_categories x
   where x.id = new.category_id and x.household_id = new.share_household_id;
  update public.qadr_household_expenses e
     set household_id = new.share_household_id, paid_by = new.user_id, date = new.date,
         payee = new.payee, amount = new.share_amount, currency = coalesce(a.currency, 'AED'),
         category_id = c_id,
         paid_from_account_id = case when a.share_name_with_household then a.id end,
         paid_from_label = case when a.share_name_with_household then a.name end,
         status = 'open', updated = now()
   where e.transaction_id = new.id and e.split_index is null;
  if not found then
    insert into public.qadr_household_expenses
      (household_id, paid_by, transaction_id, date, payee, amount, currency, category_id,
       paid_from_account_id, paid_from_label)
    values (new.share_household_id, new.user_id, new.id, new.date, new.payee, new.share_amount,
            coalesce(a.currency, 'AED'), c_id,
            case when a.share_name_with_household then a.id end,
            case when a.share_name_with_household then a.name end);
  end if;
  return new;
end $function$;

drop trigger if exists qadr_tx_sync_household_expense on public.qadr_transactions;
create trigger qadr_tx_sync_household_expense after insert or update on public.qadr_transactions
  for each row execute function public.qadr_tx_sync_household_expense();
-- Before delete: the foreign key clears transaction_id before after-triggers run.
drop trigger if exists qadr_tx_void_household_expense on public.qadr_transactions;
create trigger qadr_tx_void_household_expense before delete on public.qadr_transactions
  for each row execute function public.qadr_tx_sync_household_expense();

-- Renaming an account, or turning its "show name" switch on or off, updates the label
-- on its open shared expenses.
create or replace function public.qadr_account_share_label()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.share_name_with_household is distinct from old.share_name_with_household
     or (new.share_name_with_household and new.name is distinct from old.name) then
    update public.qadr_household_expenses e
       set paid_from_account_id = case when new.share_name_with_household then new.id end,
           paid_from_label = case when new.share_name_with_household then new.name end,
           updated = now()
      from public.qadr_transactions t
     where t.id = e.transaction_id and t.account_id = new.id;
  end if;
  return new;
end $function$;

drop trigger if exists qadr_account_share_label on public.qadr_accounts;
create trigger qadr_account_share_label after update on public.qadr_accounts
  for each row execute function public.qadr_account_share_label();

-- 4. RPCs ----------------------------------------------------------------------------------

-- Record a settle-up.
-- reimburse mode: the household pays to_user back (default: you). Pass from_account_id
--   (a household account) and to_account_id (your account) to record the transfer too.
-- split mode: from_user (default: you) pays to_user.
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
  if recipient is not null and not exists (select 1 from public.qadr_household_members m
      where m.household_id = h.id and m.user_id = recipient and m.status = 'active') then
    raise exception 'That person isn''t an active member.' using errcode = '22023'; end if;
  if payer is not null and not exists (select 1 from public.qadr_household_members m
      where m.household_id = h.id and m.user_id = payer and m.status = 'active') then
    raise exception 'That person isn''t an active member.' using errcode = '22023'; end if;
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

-- Undoing a settle-up also removes the transfer it recorded.
create or replace function public.qadr_settlement_remove_transfer()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if old.transaction_id is not null then
    delete from public.qadr_transactions t where t.id = old.transaction_id and t.type = 'transfer';
  end if;
  return old;
end $function$;

drop trigger if exists qadr_settlement_remove_transfer on public.qadr_household_settlements;
create trigger qadr_settlement_remove_transfer after delete on public.qadr_household_settlements
  for each row execute function public.qadr_settlement_remove_transfer();

-- 5. Grants ----------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_can_share_from_account', 'qadr_tx_share_default', 'qadr_tx_share_guard',
                               'qadr_tx_sync_household_expense', 'qadr_account_share_label',
                               'qadr_household_settle', 'qadr_settlement_remove_transfer') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    if r.proname = 'qadr_household_settle' then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
