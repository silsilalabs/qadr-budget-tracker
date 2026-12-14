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
select pg_temp.as_user('0b');
insert into public.qadr_accounts (id, name, type, opening_balance) values
  ('20000000-0000-0000-0000-0000000000b1', 'B Checking', 'current', 100000),
  ('20000000-0000-0000-0000-0000000000b2', 'B Savings', 'savings', 0);
insert into public.qadr_recurring (id, name, type, amount, amount_type, account_id, to_account_id, frequency, start_date, status) values
  ('30000000-0000-0000-0000-0000000000b1', 'B transfer', 'transfer', 50000, 'fixed', '20000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2', 'monthly', '2026-12-01', 'active');

select pg_temp.as_user('0a');
insert into public.qadr_accounts (id, name, type, opening_balance) values
  ('20000000-0000-0000-0000-000000000001', 'Checking', 'current', 500000),
  ('20000000-0000-0000-0000-000000000002', 'Savings', 'savings', 0);
insert into public.qadr_recurring (id, name, type, amount, amount_type, account_id, to_account_id, category_id, frequency, start_date, status) values
  ('30000000-0000-0000-0000-000000000001', 'To savings', 'transfer', 100000, 'fixed', '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', null, 'monthly', '2026-12-01', 'active'),
  ('30000000-0000-0000-0000-000000000002', 'Rent', 'expense', 400000, 'fixed', '20000000-0000-0000-0000-000000000001', null, null, 'monthly', '2026-12-01', 'active');

insert into public.qadr_goals (id, name, target_amount, color, recurring_schedule_id) values
  ('40000000-0000-0000-0000-000000000001', 'Emergency', 1000000, '#1d5b48', '30000000-0000-0000-0000-000000000001');

select pg_temp.expect(
  (select recurring_schedule_id = '30000000-0000-0000-0000-000000000001' from public.qadr_goals where id = '40000000-0000-0000-0000-000000000001'),
  'owner can earmark their recurring transfer for a goal'
);
select pg_temp.expect(
  (select current_amount = 0 from public.qadr_goals where id = '40000000-0000-0000-0000-000000000001')
    and not exists (select 1 from public.qadr_goal_contributions),
  'earmarking records no contribution'
);

do $$
begin
  update public.qadr_goals set recurring_schedule_id = '30000000-0000-0000-0000-000000000002'
  where id = '40000000-0000-0000-0000-000000000001';
  raise exception 'FAILED: expense schedule should be rejected';
exception when check_violation then
  raise notice 'ok: expense schedule rejected as a goal funding plan';
end $$;

do $$
begin
  update public.qadr_goals set recurring_schedule_id = '30000000-0000-0000-0000-0000000000b1'
  where id = '40000000-0000-0000-0000-000000000001';
  raise exception 'FAILED: another user''s schedule should be rejected';
exception when check_violation then
  raise notice 'ok: another user''s schedule rejected';
end $$;

select pg_temp.as_user('0b');
select pg_temp.expect(
  not exists (select 1 from public.qadr_goals where id = '40000000-0000-0000-0000-000000000001'),
  'another user cannot see the goal'
);

select pg_temp.as_user('0a');
delete from public.qadr_recurring where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select recurring_schedule_id is null from public.qadr_goals where id = '40000000-0000-0000-0000-000000000001'),
  'deleting the schedule unlinks the goal but keeps it'
);

reset role;
select pg_temp.expect(
  not has_table_privilege('anon', 'public.qadr_goals', 'select')
    and not has_table_privilege('authenticated', 'public.qadr_goals', 'truncate')
    and not has_table_privilege('authenticated', 'public.qadr_goals', 'trigger')
    and not has_table_privilege('authenticated', 'public.qadr_goals', 'references'),
  'qadr_goals grants: no anon, no truncate/trigger/references for authenticated'
);
select pg_temp.expect(
  not has_function_privilege('authenticated', 'public.qadr_goal_funding_guard()', 'execute'),
  'guard function is not callable by API roles'
);

\echo ALL GOAL FUNDING PLAN CHECKS PASSED
