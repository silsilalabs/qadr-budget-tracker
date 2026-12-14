begin;
set local lock_timeout = '10s';

-- Loan-expense backfill is opt-in. Keep legacy ordinary expense duplicates
-- intact, but don't allow any old or new client to duplicate a protected link.
alter table public.qadr_recurring_occurrences
  add column loan_history_link boolean not null default false;
create unique index qadr_loan_history_occurrence_key
  on public.qadr_recurring_occurrences (recurring_id, occurrence_date)
  where loan_history_link;
create unique index qadr_loan_history_transaction_key
  on public.qadr_recurring_occurrences (transaction_id)
  where loan_history_link;

create schema if not exists qadr_recurring_integrity;
revoke all on schema qadr_recurring_integrity from public, anon, authenticated, service_role;
create table qadr_recurring_integrity.expense_writers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  touched_at timestamptz not null default transaction_timestamp()
);
revoke all on table qadr_recurring_integrity.expense_writers from public, anon, authenticated, service_role;

create function qadr_recurring_integrity.guard_loan_expense_history()
returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  schedule public.qadr_recurring%rowtype;
  payment public.qadr_transactions%rowtype;
  window_days integer;
  occurrence_month date;
  month_offset integer;
begin
  select * into schedule from public.qadr_recurring
    where id = new.recurring_id and user_id = new.user_id for share;

  -- Preserve the claim when legacy clients update an existing marked link.
  -- The stable reason also preserves the marker in portable JSON backups.
  new.loan_history_link := coalesce(new.loan_history_link, false)
    or coalesce(new.match_reason = 'Linked from loan expense history', false)
    or (tg_op = 'UPDATE' and old.loan_history_link);
  if not found or schedule.type <> 'expense' then
    if new.loan_history_link then
      raise exception 'Only a matching expense can be linked as loan payment history.' using errcode = '23514';
    end if;
    return new;
  end if;

  -- A per-owner row lock serializes marked and ordinary expense writes.
  -- An UPDATE rather than an advisory lock alone also fails closed under
  -- repeatable-read if someone attempts to use an older snapshot.
  insert into qadr_recurring_integrity.expense_writers (user_id)
    values (new.user_id)
    on conflict (user_id) do update set touched_at = transaction_timestamp();

  if exists (
    select 1 from public.qadr_recurring_occurrences o
     where o.user_id = new.user_id and o.id is distinct from new.id
       and (new.loan_history_link or o.loan_history_link)
       and ((o.recurring_id = new.recurring_id and o.occurrence_date = new.occurrence_date)
            or o.transaction_id = new.transaction_id)
  ) then
    raise exception 'This payment or scheduled date is already linked.' using errcode = '23505';
  end if;

  if new.loan_history_link then
    select * into payment from public.qadr_transactions where id = new.transaction_id
      and user_id = new.user_id and type = 'expense' for share;
    window_days := case schedule.frequency
      when 'daily' then 0 when 'weekly' then 3 when 'monthly' then 16
      when 'quarterly' then 20 when 'yearly' then 30 end;
    if not found
       or payment.account_id is distinct from schedule.account_id
       or (schedule.category_id is not null and payment.category_id is distinct from schedule.category_id)
       or payment.amount <= 0
       or coalesce(jsonb_array_length(payment.splits), 0) > 0
       or abs(payment.date - new.occurrence_date) > window_days
       or (schedule.end_date is not null and new.occurrence_date > schedule.end_date) then
      raise exception 'Link an existing loan expense matching the schedule account, category and date.'
        using errcode = '23514';
    end if;
    occurrence_month := date_trunc('month', new.occurrence_date)::date;
    month_offset := (extract(year from new.occurrence_date)::integer - extract(year from schedule.start_date)::integer) * 12
      + extract(month from new.occurrence_date)::integer - extract(month from schedule.start_date)::integer;
    if (schedule.frequency = 'weekly' and (new.occurrence_date - schedule.start_date) % 7 <> 0)
       or (schedule.frequency in ('monthly', 'quarterly', 'yearly') and (
         month_offset % (case schedule.frequency when 'yearly' then 12 when 'quarterly' then 3 else 1 end) <> 0
         or new.occurrence_date <>
           occurrence_month + (
             least(extract(day from schedule.start_date)::integer,
                   extract(day from occurrence_month + interval '1 month - 1 day')::integer) - 1
           )
       )) then
      raise exception 'The payment date does not match the schedule cadence.' using errcode = '23514';
    end if;
    new.match_source := 'manual';
    new.match_reason := 'Linked from loan expense history';
  end if;
  return new;
end
$function$;

create trigger qadr_loan_expense_history_guard
before insert or update on public.qadr_recurring_occurrences
for each row execute function qadr_recurring_integrity.guard_loan_expense_history();

revoke execute on function qadr_recurring_integrity.guard_loan_expense_history() from public, anon, authenticated, service_role;

commit;
