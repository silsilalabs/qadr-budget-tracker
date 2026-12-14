-- Who shares each expense: a subset of members, or fixed amounts.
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
create or replace function pg_temp.fails_with(q text, code text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then
     if sqlstate <> code then raise; end if; raise notice 'ok: %', what; return;
     end; raise exception 'FAILED: %', what; end $$;
create or replace function pg_temp.expense(p text) returns uuid language sql as
  $$ select id from public.qadr_household_expenses where payee = p and status = 'open' $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select 'b', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'c', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'd', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where role = 'b'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B card');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'c'));
select pg_temp.as_user('0d');
select public.qadr_household_join((select code from codes where role = 'd'));

select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000001', 'expense', 900, '20000000-0000-0000-0000-0000000000a1', '2026-06-01', 'Taxi',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.parts('Taxi') = 'a:225,b:225,c:225,d:225', 'by default everyone in the household shares it');

select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'),
  array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b']::uuid[]);
select pg_temp.expect(pg_temp.parts('Taxi') = 'a:450,b:450', 'the payer can split it between just two people');

select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'), null,
  '{"00000000-0000-0000-0000-00000000000a": 200, "00000000-0000-0000-0000-00000000000c": 700}');
select pg_temp.expect(pg_temp.parts('Taxi') = 'a:200,c:700', 'or give each person a fixed amount');

select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'), null,
  '{"00000000-0000-0000-0000-00000000000a": 200, "00000000-0000-0000-0000-00000000000c": 600}')$$, '22023', 'fixed amounts must add up to the expense');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'), null,
  '{"00000000-0000-0000-0000-00000000000a": 899.5, "00000000-0000-0000-0000-00000000000c": 0.5}')$$, '22023', 'fixed amounts are whole minor units');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'),
  array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000e']::uuid[])$$, '22023', 'everyone sharing must be in the household');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'), '{}'::uuid[])$$, '22023', 'at least one person shares it');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'),
  array['00000000-0000-0000-0000-00000000000a']::uuid[], '{"00000000-0000-0000-0000-00000000000a": 900}')$$, '22023', 'people or amounts, not both');
select pg_temp.expect(pg_temp.parts('Taxi') = 'a:200,c:700', 'a refused change leaves the parts alone');

-- Editing the amount keeps the same people, rescaled.
update public.qadr_transactions set share_amount = 450 where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect(pg_temp.parts('Taxi') = 'a:100,c:350', 'editing the shared amount rescales the chosen parts');

select pg_temp.as_user('0b');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'),
  array['00000000-0000-0000-0000-00000000000b']::uuid[])$$, '42501', 'another editor can''t change who shares someone else''s expense');
select pg_temp.as_user('0d');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares(pg_temp.expense('Taxi'), null::uuid[])$$, '42501', 'a viewer can''t either');
select pg_temp.as_user('0e');
select pg_temp.fails_with($$select public.qadr_household_set_expense_shares('00000000-0000-0000-0000-000000000000'::uuid)$$, 'P0002', 'an outsider sees nothing');

-- B shares one of their own; the owner can still adjust it.
select pg_temp.as_user('0b');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000002', 'expense', 300, '20000000-0000-0000-0000-0000000000b1', '2026-06-02', 'Cinema',
          '10000000-0000-0000-0000-000000000001');
select public.qadr_household_set_expense_shares(pg_temp.expense('Cinema'),
  array['00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c']::uuid[]);
select pg_temp.expect(pg_temp.parts('Cinema') = 'b:150,c:150', 'any editor can split their own expense');
select pg_temp.as_user('0a');
select public.qadr_household_set_expense_shares(pg_temp.expense('Cinema'));
select pg_temp.expect(pg_temp.parts('Cinema') = 'a:75,b:75,c:75,d:75', 'an owner can reset it to the household''s usual split');
reset role;
\echo ALL HOUSEHOLD EXPENSE PARTICIPANT CHECKS PASSED
