-- Each shared expense keeps the split it had when it was shared: members joining
-- or leaving and weight changes leave old expenses alone.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
-- "user:amount, user:amount" for one expense, by payee.
create or replace function pg_temp.parts(p text) returns text language sql as
  $$ select coalesce(string_agg(right(s.user_id::text, 1) || ':' || s.amount, ',' order by s.user_id), '')
       from public.qadr_household_expense_shares s
       join public.qadr_household_expenses e on e.id = s.expense_id
      where e.payee = p and e.status = 'open' $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select 'b', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'c', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where role = 'b'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B card');

-- A and B are the household when A shares groceries.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000001', 'expense', 300, '20000000-0000-0000-0000-0000000000a1', '2026-06-01', 'Groceries',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:150,b:150', 'a new shared expense is split between today''s members');

-- C joins: the old expense stays between A and B; a new one includes C.
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'c'));
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:150,b:150', 'a member joining doesn''t change old expenses');
select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000002', 'expense', 100, '20000000-0000-0000-0000-0000000000a1', '2026-07-01', 'Dinner',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.parts('Dinner') = 'a:34,b:33,c:33', 'parts add up to the expense (largest remainder)');

-- Weights change: only new expenses follow them.
update public.qadr_households set split = '{"00000000-0000-0000-0000-00000000000a": 2, "00000000-0000-0000-0000-00000000000b": 1, "00000000-0000-0000-0000-00000000000c": 1}'
 where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:150,b:150' and pg_temp.parts('Dinner') = 'a:34,b:33,c:33',
  'a weight change doesn''t re-split old expenses');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000003', 'expense', 400, '20000000-0000-0000-0000-0000000000a1', '2026-08-01', 'Utilities',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.parts('Utilities') = 'a:200,b:100,c:100', 'a new expense uses the new weights');

-- B leaves: B's parts stay, so B still owes them.
select pg_temp.as_user('0b');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001', keep_balance => true);
select pg_temp.as_user('0a');
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:150,b:150', 'a member leaving keeps their part of old expenses');

-- Editing the shared amount rescales the same people (B included).
update public.qadr_transactions set amount = 200, share_amount = 200 where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:100,b:100', 'editing the amount rescales the same people''s parts');
update public.qadr_transactions set share_amount = 99 where id = '30000000-0000-0000-0000-000000000003';
select pg_temp.expect(pg_temp.parts('Utilities') = 'a:49,b:25,c:25',
  'rescaling keeps the old proportions');
update public.qadr_transactions set payee = 'Utilities bill' where id = '30000000-0000-0000-0000-000000000003';
select pg_temp.expect(pg_temp.parts('Utilities bill') = 'a:49,b:25,c:25', 'other edits leave the parts alone');

-- Unsharing and sharing again takes a fresh snapshot (now A and C).
update public.qadr_transactions set share_household_id = null where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(pg_temp.parts('Groceries') = '', 'an unshared expense isn''t open');
update public.qadr_transactions set share_household_id = '10000000-0000-0000-0000-000000000001', share_amount = 200
 where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:133,c:67', 'sharing again splits between the members at that time');

-- Access.
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_household_expense_shares) > 0, 'members see the parts');
select pg_temp.fails($$insert into public.qadr_household_expense_shares (expense_id, household_id, user_id, amount)
  select id, household_id, '00000000-0000-0000-0000-00000000000c', 1 from public.qadr_household_expenses limit 1$$, 'nobody writes parts directly');
select pg_temp.fails($$update public.qadr_household_expense_shares set amount = 1$$, 'nobody edits parts directly');
select pg_temp.fails($$select public.qadr_household_snapshot_shares((select id from public.qadr_household_expenses limit 1))$$, 'the snapshot function is internal');
select pg_temp.as_user('0d');
select pg_temp.expect(not exists (select 1 from public.qadr_household_expense_shares), 'an outsider sees no parts');

-- Backfill: an expense with no parts gets its payer and the members who had
-- joined before it was shared.
reset role;
delete from public.qadr_household_expense_shares s using public.qadr_household_expenses e
 where e.id = s.expense_id and e.payee = 'Dinner';
update public.qadr_household_members set joined_at = now() + interval '1 day'
 where user_id = '00000000-0000-0000-0000-00000000000c';
\ir ../migrations/20261218000100_household_expense_shares.sql
select pg_temp.expect(pg_temp.parts('Dinner') = 'a:100', 'backfill leaves out members who joined later');
select pg_temp.expect(pg_temp.parts('Groceries') = 'a:133,c:67', 're-running the migration keeps existing parts');
\echo ALL EXPENSE SHARE CHECKS PASSED
