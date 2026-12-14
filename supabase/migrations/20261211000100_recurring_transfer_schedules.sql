-- Stage 1: user-owned schedules link already recorded same-currency transfers.
-- No changes to existing schedules, occurrences, or transactions.
alter table public.qadr_recurring
  add column to_account_id uuid references public.qadr_accounts(id) on delete cascade,
  drop constraint qadr_recurring_type_check,
  add constraint qadr_recurring_type_check check (type in ('expense', 'income', 'transfer')),
  add constraint qadr_recurring_transfer_shape check (
    (type <> 'transfer' and to_account_id is null)
    or (type = 'transfer' and to_account_id is not null and to_account_id <> account_id
        and category_id is null and amount_type = 'fixed')
  );
create index qadr_recurring_to_account_idx on public.qadr_recurring(to_account_id)
  where to_account_id is not null;

-- Limit new uniqueness enforcement to transfer links. Existing installations may
-- already have duplicate income/expense links, which this migration must not modify.
alter table public.qadr_recurring_occurrences
  add column transfer_link boolean not null default false;
create unique index qadr_recurring_transfer_occurrence_unique
  on public.qadr_recurring_occurrences(recurring_id, occurrence_date) where transfer_link;
create unique index qadr_recurring_transfer_transaction_unique
  on public.qadr_recurring_occurrences(transaction_id) where transfer_link;

create function public.qadr_recurring_transfer_guard()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  src_currency text;
  dst_currency text;
begin
  if tg_op = 'UPDATE' and (old.type = 'transfer' or new.type = 'transfer')
    and (new.type, new.account_id, new.to_account_id)
        is distinct from (old.type, old.account_id, old.to_account_id)
    and exists (select 1 from public.qadr_recurring_occurrences o where o.recurring_id = old.id)
  then
    raise exception 'Unlink confirmed occurrences before changing transfer accounts or type.' using errcode = '23514';
  end if;
  if new.type <> 'transfer' then return new; end if;

  if not public.qadr_user_can_edit_account(new.user_id, new.account_id)
     or not public.qadr_user_can_edit_account(new.user_id, new.to_account_id) then
    raise exception 'Edit access to both scheduled accounts is required.' using errcode = '42501';
  end if;

  select coalesce(a.currency, 'AED') into src_currency from public.qadr_accounts a where a.id = new.account_id;
  select coalesce(a.currency, 'AED') into dst_currency from public.qadr_accounts a where a.id = new.to_account_id;
  if src_currency is distinct from dst_currency
      or (new.currency is not null and new.currency is distinct from src_currency) then
    raise exception 'Recurring transfers require accounts in the same currency.' using errcode = '23514';
  end if;
  return new;
end
$function$;
create trigger qadr_recurring_transfer_guard before insert or update on public.qadr_recurring
  for each row execute function public.qadr_recurring_transfer_guard();

create or replace function public.qadr_occurrence_guard()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  r public.qadr_recurring%rowtype;
  t public.qadr_transactions%rowtype;
begin
  select * into r from public.qadr_recurring s
    where s.id = new.recurring_id and s.user_id = new.user_id for share;
  if not found then
    raise exception 'Recurring schedule must belong to the same user' using errcode = '23514';
  end if;
  new.transfer_link := r.type = 'transfer';
  if new.transaction_id is null then
    if new.transfer_link then
      raise exception 'Link an existing transfer.' using errcode = '23514';
    end if;
    return new;
  end if;
  select * into t from public.qadr_transactions tx
    where tx.id = new.transaction_id and tx.user_id = new.user_id and tx.type = r.type for share;
  if not found then
    raise exception 'Transaction type must match the recurring schedule' using errcode = '23514';
  end if;
  if new.transfer_link then
    if not public.qadr_user_can_edit_account(new.user_id, r.account_id)
       or not public.qadr_user_can_edit_account(new.user_id, r.to_account_id) then
      raise exception 'Edit access to both scheduled accounts is required.' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.qadr_accounts a join public.qadr_accounts b on b.id = r.to_account_id
      where a.id = r.account_id and a.currency = b.currency
        and (r.currency is null or r.currency = a.currency)
    ) then
      raise exception 'Recurring transfers require accounts in the same currency.' using errcode = '23514';
    end if;
    if t.account_id is distinct from r.account_id
       or t.to_account_id is distinct from r.to_account_id
       or coalesce(t.to_amount, t.amount) <> t.amount then
      raise exception 'Link an existing transfer between the scheduled accounts in the same direction.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$function$;

create function public.qadr_linked_transfer_edit_guard()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if coalesce(current_setting('qadr.detaching', true), '') = 'on' then return new; end if;
  if old.type = 'transfer'
     and ((new.type, new.account_id, new.to_account_id) is distinct from (old.type, old.account_id, old.to_account_id)
          or coalesce(new.to_amount, new.amount) <> new.amount)
     and exists (select 1 from public.qadr_recurring_occurrences o
                 where o.transaction_id = old.id and o.transfer_link)
  then
    raise exception 'Unlink this recurring occurrence before changing the transfer accounts or type.' using errcode = '23514';
  end if;
  return new;
end
$function$;
create trigger qadr_linked_transfer_edit_guard before update on public.qadr_transactions
  for each row execute function public.qadr_linked_transfer_edit_guard();

revoke execute on function public.qadr_recurring_transfer_guard() from public, anon, authenticated;
revoke execute on function public.qadr_linked_transfer_edit_guard() from public, anon, authenticated;
