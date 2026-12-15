-- Recurring transfer schedules can move to other accounts and keep their
-- history. A linked transfer must still share one end with its schedule:
-- it leaves the scheduled source account or arrives at the scheduled
-- destination. The app only offers new links that match both ends.
-- No existing schedules, occurrences or transactions are changed.

create or replace function public.qadr_recurring_transfer_guard()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  src_currency text;
  dst_currency text;
begin
  if tg_op = 'UPDATE' and (old.type = 'transfer' or new.type = 'transfer')
    and exists (select 1 from public.qadr_recurring_occurrences o where o.recurring_id = old.id)
  then
    if new.type is distinct from old.type then
      raise exception 'Unlink confirmed occurrences before changing the schedule type.' using errcode = '23514';
    end if;
    if (new.account_id, new.to_account_id) is distinct from (old.account_id, old.to_account_id)
      and exists (
        select 1 from public.qadr_recurring_occurrences o
          join public.qadr_transactions t on t.id = o.transaction_id
         where o.recurring_id = old.id
           and t.account_id is distinct from new.account_id
           and t.to_account_id is distinct from new.to_account_id)
    then
      raise exception 'Change one account at a time, or unlink older transfers that use neither new account.' using errcode = '23514';
    end if;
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
    if not public.qadr_user_can_edit_account(new.user_id, t.account_id)
       or not public.qadr_user_can_edit_account(new.user_id, t.to_account_id) then
      raise exception 'Edit access to both transfer accounts is required.' using errcode = '42501';
    end if;
    if (t.account_id is distinct from r.account_id and t.to_account_id is distinct from r.to_account_id)
       or coalesce(t.to_amount, t.amount) <> t.amount
       or not exists (
         select 1 from public.qadr_accounts ta
           join public.qadr_accounts tb on tb.id = t.to_account_id
           join public.qadr_accounts ra on ra.id = r.account_id
          where ta.id = t.account_id
            and coalesce(ta.currency, 'AED') = coalesce(tb.currency, 'AED')
            and coalesce(ta.currency, 'AED') = coalesce(ra.currency, 'AED')) then
      raise exception 'Link an existing transfer that leaves or reaches a scheduled account in the same direction.' using errcode = '23514';
    end if;
  end if;
  return new;
end
$function$;

revoke execute on function public.qadr_recurring_transfer_guard() from public, anon, authenticated;
revoke execute on function public.qadr_occurrence_guard() from public, anon, authenticated;
