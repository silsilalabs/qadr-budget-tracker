\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(tail text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || tail, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.rows(q text) returns bigint language plpgsql as
  $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
create table loan_test_invites (role text, code text);
grant all on loan_test_invites to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Example home');
insert into loan_test_invites select 'editor', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into loan_test_invites select 'viewer', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into public.qadr_accounts (id, name, opening_balance, household_id, household_owned, off_budget) values
  ('20000000-0000-0000-0000-000000000001', 'Private funds', 100000, null, false, false),
  ('20000000-0000-0000-0000-000000000002', 'Joint balance', -50000, '10000000-0000-0000-0000-000000000001', true, true);

insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, date) values
  ('30000000-0000-0000-0000-000000000001', 'transfer', 5000, '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '2026-12-05'),
  ('30000000-0000-0000-0000-000000000002', 'transfer', 1000, '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-06');

select pg_temp.expect((select count(*) from public.qadr_accounts where not is_loan) = 2, 'default does not classify any accounts');
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = true where id = '20000000-0000-0000-0000-000000000001'$$) = 1, 'personal owner can classify a positive account without flipping sign');
select pg_temp.expect((select is_loan and opening_balance = 100000 and not off_budget from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000001'), 'positive balance and budget flag unchanged');

select pg_temp.as_user('0b');
select public.qadr_household_join((select code from loan_test_invites where role = 'editor'));
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = true where id = '20000000-0000-0000-0000-000000000002'$$) = 1, 'active editor can classify joint account');
select pg_temp.expect((select is_loan and opening_balance = -50000 and off_budget and household_owned from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000002'), 'joint balance, budget and ownership retained');
select pg_temp.expect((select amount = 5000 and to_account_id = '20000000-0000-0000-0000-000000000002' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'), 'receiving account history retained');
select pg_temp.expect((select amount = 1000 and account_id = '20000000-0000-0000-0000-000000000002' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002'), 'sending account history retained');
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = false where id = '20000000-0000-0000-0000-000000000001'$$) = 0, 'editor cannot touch another member private account');

select pg_temp.as_user('0c');
select public.qadr_household_join((select code from loan_test_invites where role = 'viewer'));
select pg_temp.expect((select is_loan from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000002'), 'viewer sees classification');
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = false where id = '20000000-0000-0000-0000-000000000002'$$) = 0, 'viewer cannot change classification');
select pg_temp.as_user('0d');
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = false where id = '20000000-0000-0000-0000-000000000002'$$) = 0, 'nonmember cannot change classification');

select pg_temp.as_user('0a');
select pg_temp.expect(pg_temp.rows($$update public.qadr_accounts set is_loan = false where id = '20000000-0000-0000-0000-000000000002'$$) = 1, 'owner can reverse the classification');
select pg_temp.expect((select not is_loan and opening_balance = -50000 and off_budget and household_owned from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000002'), 'reversal leaves balance, budget and ownership unchanged');
reset role;
\echo ALL ACCOUNT LOAN CLASSIFICATION CHECKS PASSED
