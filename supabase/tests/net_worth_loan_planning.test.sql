\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(tail text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || tail, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

set role authenticated;
select pg_temp.as_user('0a');

insert into public.qadr_accounts (id, name, type, opening_balance, off_budget, is_loan) values
  ('20000000-0000-0000-0000-000000000001', 'Checking', 'current', 500000, false, false),
  ('20000000-0000-0000-0000-000000000002', 'Tracking Brokerage', 'other', 800000, true, false),
  ('20000000-0000-0000-0000-000000000003', 'Car Loan', 'other', -3500000, true, true);

insert into public.qadr_recurring (id, name, type, amount, amount_type, account_id, to_account_id, frequency, start_date, status) values
  ('30000000-0000-0000-0000-000000000001', 'Car Loan Payment', 'transfer', 150000, 'fixed', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'monthly', '2026-12-01', 'active');

-- Explicit tracking-only inclusion does not change off_budget flag.
insert into public.qadr_net_worth_account_inclusions (account_id, include_in_net_worth)
values ('20000000-0000-0000-0000-000000000002', true);

select pg_temp.expect(
  (select off_budget from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000002'),
  'including a tracking account in Net Worth leaves off_budget true'
);

-- Linked separately valued Net Worth item enforces 1:1 per user.
select public.qadr_save_net_worth_item(
  jsonb_build_object(
    'name', 'ETF Holdings',
    'kind', 'asset',
    'category', 'investment',
    'current_value', 920000,
    'as_of_date', '2026-12-09',
    'color', '#1d5b48',
    'linked_account_id', '20000000-0000-0000-0000-000000000002'
  ),
  null,
  'op-link-1'
);

select pg_temp.expect(
  (select linked_account_id = '20000000-0000-0000-0000-000000000002' from public.qadr_net_worth_items where name = 'ETF Holdings'),
  'linked_account_id persisted via qadr_save_net_worth_item'
);

-- Duplicate link to same account must fail.
do $$
begin
  perform public.qadr_save_net_worth_item(
    jsonb_build_object(
      'name', 'Duplicate ETF',
      'kind', 'asset',
      'category', 'investment',
      'current_value', 100000,
      'as_of_date', '2026-12-09',
      'color', '#1d5b48',
      'linked_account_id', '20000000-0000-0000-0000-000000000002'
    ),
    null,
    'op-link-dup'
  );
  raise exception 'FAILED: duplicate linked_account_id should have raised unique violation';
exception when unique_violation then
  raise notice 'ok: duplicate linked_account_id rejected';
end $$;

-- Loan payoff plan links to loan account + recurring schedule without altering loan balance.
insert into public.qadr_loan_payoff_plans (account_id, rate_type, annual_rate_bps, recurring_schedule_id, notes)
values ('20000000-0000-0000-0000-000000000003', 'fixed_apr', 450, '30000000-0000-0000-0000-000000000001', 'Fixed auto loan');

select pg_temp.expect(
  (select count(*) from public.qadr_loan_payoff_plans where account_id = '20000000-0000-0000-0000-000000000003') = 1,
  'owner can save loan payoff plan'
);

-- Match the client's INSERT ... ON CONFLICT ... DO UPDATE path and
-- verify that the server owns the timestamps on both branches.
select pg_temp.expect(
  (select created_at = updated_at from public.qadr_net_worth_account_inclusions),
  'inclusion insert initializes both timestamps'
);
select pg_temp.expect(
  (select created_at = updated_at from public.qadr_loan_payoff_plans),
  'plan insert initializes both timestamps'
);

insert into public.qadr_net_worth_account_inclusions (account_id, include_in_net_worth, created_at, updated_at)
values ('20000000-0000-0000-0000-000000000002', false, 'infinity', 'infinity')
on conflict (user_id, account_id) do update set
  include_in_net_worth = excluded.include_in_net_worth,
  created_at = 'infinity',
  updated_at = 'infinity';
select pg_temp.expect(
  (select not include_in_net_worth and isfinite(created_at) and
    updated_at >= created_at and isfinite(updated_at)
    from public.qadr_net_worth_account_inclusions),
  'upsert changes the inclusion while keeping server-owned timestamps'
);

insert into public.qadr_loan_payoff_plans (account_id, rate_type, notes)
values ('20000000-0000-0000-0000-000000000003', 'fixed_apr', 'Edited auto loan')
on conflict (user_id, account_id) do update set
  notes = excluded.notes, created_at = 'infinity', updated_at = 'infinity';
select pg_temp.expect(
  (select notes = 'Edited auto loan' and isfinite(created_at) and
    updated_at >= created_at and isfinite(updated_at) and recurring_schedule_id is not null
    from public.qadr_loan_payoff_plans),
  'upsert edits the same loan plan with server-owned timestamps and preserves its schedule'
);
select pg_temp.expect(
  (select off_budget and opening_balance = -3500000 from public.qadr_accounts
    where id = '20000000-0000-0000-0000-000000000003'),
  'loan planning and toggles do not change existing account data'
);

-- User B cannot view or reference User A's accounts, inclusions, or loan plans.
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_net_worth_account_inclusions) = 0, 'other user cannot see inclusions');
select pg_temp.expect((select count(*) from public.qadr_loan_payoff_plans) = 0, 'other user cannot see loan plans');

do $$
begin
  insert into public.qadr_net_worth_account_inclusions (account_id, include_in_net_worth)
  values ('20000000-0000-0000-0000-000000000002', true);
  raise exception 'FAILED: user B should not reference user A account in inclusions';
exception when insufficient_privilege then
  raise notice 'ok: inclusion guard blocks cross-user account reference';
end $$;

do $$
begin
  insert into public.qadr_loan_payoff_plans (account_id, rate_type, annual_rate_bps, planned_payment_amount, payment_frequency)
  values ('20000000-0000-0000-0000-000000000003', 'interest_free', 0, 100000, 'monthly');
  raise exception 'FAILED: user B should not create loan plan for user A account';
exception when insufficient_privilege then
  raise notice 'ok: loan plan guard blocks cross-user account reference';
end $$;

-- Deleting the recurring schedule clears recurring_schedule_id on the plan cleanly.
select pg_temp.as_user('0a');
delete from public.qadr_recurring where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select recurring_schedule_id is null from public.qadr_loan_payoff_plans where account_id = '20000000-0000-0000-0000-000000000003'),
  'deleting recurring schedule sets recurring_schedule_id to null'
);

reset role;
\echo ALL NET WORTH AND LOAN PLANNING CHECKS PASSED
