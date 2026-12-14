-- Shared expenses: sharing personal spending with a household, what the household
-- sees, automatic sharing by category, and settling up.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;

set role authenticated;
-- A creates Home (with a joint account) and invites B (editor) and C (viewer).
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select 'editor', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'viewer', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into public.qadr_accounts (id, name, household_id, household_owned)
  values ('20000000-0000-0000-0000-00000000000f', 'Joint', '10000000-0000-0000-0000-000000000001', true);
insert into public.qadr_accounts (id, name, share_name_with_household) values ('20000000-0000-0000-0000-0000000000a1', 'A Visa', true);
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a2', 'A Cash');
insert into public.qadr_categories (id, name, household_id) values ('40000000-0000-0000-0000-0000000000f1', 'Home groceries', '10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where role = 'editor'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B card');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'viewer'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000c1', 'C card');

-- Sharing by hand.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, category_id, share_household_id, share_amount, notes)
  values ('30000000-0000-0000-0000-000000000001', 'expense', 300, '20000000-0000-0000-0000-0000000000a1', '2026-12-01', 'Carrefour',
          '40000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 220, 'private note');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000002', 'expense', 50, '20000000-0000-0000-0000-0000000000a2', '2026-12-02', 'Bakery',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_household_expenses where status = 'open') = 2, 'B sees both shared expenses');
select pg_temp.expect((select amount || ':' || paid_from_label || ':' || category_id from public.qadr_household_expenses where payee = 'Carrefour')
  = '220:A Visa:40000000-0000-0000-0000-0000000000f1', 'B sees the shared part, the card''s name and the household category');
select pg_temp.expect((select amount::text || ':' || coalesce(paid_from_label, '-') from public.qadr_household_expenses where payee = 'Bakery') = '50:-', 'no share amount means all of it; a hidden account shows no name');
select pg_temp.expect(not exists (select 1 from public.qadr_household_expenses where note = 'private note'), 'private notes stay private');
select pg_temp.expect(not exists (select 1 from public.qadr_transactions), 'B sees none of A''s transactions');
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000a1'), 'B does not see A''s card');
select pg_temp.fails($$insert into public.qadr_household_expenses (household_id, date, amount) values ('10000000-0000-0000-0000-000000000001', current_date, 1)$$, 'nobody writes shared expenses directly');
select pg_temp.as_user('0d');
select pg_temp.expect(not exists (select 1 from public.qadr_household_expenses), 'an outsider sees no shared expenses');

-- What can't be shared.
select pg_temp.as_user('0a');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, share_household_id, share_amount) values ('expense', 10, '20000000-0000-0000-0000-0000000000a1', current_date, '10000000-0000-0000-0000-000000000001', 11)$$, 'share can''t exceed the expense');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, share_household_id) values ('expense', 10, '20000000-0000-0000-0000-00000000000f', current_date, '10000000-0000-0000-0000-000000000001')$$, 'joint spending is already the household''s');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, share_household_id) values ('transfer', 10, '20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a2', current_date, '10000000-0000-0000-0000-000000000001')$$, 'a transfer can''t be shared');
select pg_temp.as_user('0c');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, share_household_id) values ('expense', 10, '20000000-0000-0000-0000-0000000000c1', current_date, '10000000-0000-0000-0000-000000000001')$$, 'a viewer can''t share');
select pg_temp.as_user('0d');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000d1', 'D card');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, share_household_id) values ('expense', 10, '20000000-0000-0000-0000-0000000000d1', current_date, '10000000-0000-0000-0000-000000000001')$$, 'an outsider can''t share');

-- Sharing by category: Groceries, always, Home, 100%, only on the Visa.
select pg_temp.as_user('0a');
insert into public.qadr_categories (id, name, share_mode, share_household_id, share_account_ids)
  values ('40000000-0000-0000-0000-0000000000a1', 'Groceries', 'always', '10000000-0000-0000-0000-000000000001', '["20000000-0000-0000-0000-0000000000a1"]');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, category_id)
  values ('30000000-0000-0000-0000-000000000003', 'expense', 120, '20000000-0000-0000-0000-0000000000a1', '2026-12-03', 'Lulu', '40000000-0000-0000-0000-0000000000a1'),
         ('30000000-0000-0000-0000-000000000004', 'expense', 40, '20000000-0000-0000-0000-0000000000a2', '2026-12-03', 'Corner shop', '40000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((select share_amount from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000003') = 120, 'Groceries on the Visa is shared automatically');
select pg_temp.expect((select share_household_id from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000004') is null, 'Groceries in cash is not (account filter)');
update public.qadr_categories set share_percent = 50, share_account_ids = '[]' where id = '40000000-0000-0000-0000-0000000000a1';
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, category_id)
  values ('30000000-0000-0000-0000-000000000005', 'expense', 90, '20000000-0000-0000-0000-0000000000a2', '2026-12-04', 'Market', '40000000-0000-0000-0000-0000000000a1');
select pg_temp.expect((select share_amount from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005') = 45, 'a 50% category shares half');
update public.qadr_transactions set share_household_id = null where id = '30000000-0000-0000-0000-000000000005';
select pg_temp.expect((select share_household_id from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005') is null, 'unsharing by hand sticks');
select pg_temp.expect((select status from public.qadr_household_expenses where transaction_id = '30000000-0000-0000-0000-000000000005') = 'void', 'unsharing voids the shared expense');
update public.qadr_transactions set category_id = '40000000-0000-0000-0000-0000000000a1' where id = '30000000-0000-0000-0000-000000000002';
select pg_temp.expect((select share_amount from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002') = 50, 'moving a shared expense into the category keeps the hand-set share');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, category_id, share_opt_out)
  values ('30000000-0000-0000-0000-000000000006', 'expense', 70, '20000000-0000-0000-0000-0000000000a2', '2026-12-04', 'Just mine', '40000000-0000-0000-0000-0000000000a1', true);
select pg_temp.expect((select share_household_id from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000006') is null, 'picking Just me beats an always-share category');

-- Edits and deletes flow through; renaming or hiding the account updates the label.
update public.qadr_transactions set share_amount = 200, payee = 'Carrefour Mall' where id = '30000000-0000-0000-0000-000000000001';
update public.qadr_accounts set name = 'A Visa Gold' where id = '20000000-0000-0000-0000-0000000000a1';
select pg_temp.as_user('0b');
select pg_temp.expect((select amount || ':' || payee || ':' || paid_from_label from public.qadr_household_expenses where transaction_id is not null and payee like 'Carrefour%')
  = '200:Carrefour Mall:A Visa Gold', 'edits and renames reach the household');
select pg_temp.as_user('0a');
update public.qadr_accounts set share_name_with_household = false where id = '20000000-0000-0000-0000-0000000000a1';
delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000003';
select pg_temp.as_user('0b');
select pg_temp.expect(not exists (select 1 from public.qadr_household_expenses where paid_from_label is not null), 'hiding the account name removes it from shared expenses');
select pg_temp.expect((select status from public.qadr_household_expenses where payee = 'Lulu') = 'void', 'deleting the source voids the shared expense');

-- Settling up (reimburse): the household pays A back from Joint.
select pg_temp.as_user('0a');
select pg_temp.expect((public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 250,
  from_account_id => '20000000-0000-0000-0000-00000000000f', to_account_id => '20000000-0000-0000-0000-0000000000a1'))->>'to_user'
  = '00000000-0000-0000-0000-00000000000a', 'A records a reimbursement from Joint');
select pg_temp.expect((select type || ':' || amount from public.qadr_transactions where account_id = '20000000-0000-0000-0000-00000000000f') = 'transfer:250', 'the reimbursement is a transfer');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 10, from_account_id => '20000000-0000-0000-0000-0000000000a2', to_account_id => '20000000-0000-0000-0000-0000000000a1')$$, 'reimbursing must come from a household account');
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000a3', 'A Dollars', 'USD');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 10, from_account_id => '20000000-0000-0000-0000-00000000000f', to_account_id => '20000000-0000-0000-0000-0000000000a3')$$, 'a settle-up transfer can''t cross currencies');
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_household_settlements) = 1, 'B sees the settlement');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 10, from_account_id => '20000000-0000-0000-0000-00000000000f', to_account_id => '20000000-0000-0000-0000-0000000000a1')$$, 'B can''t pay into A''s card');
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 10)$$, 'a viewer can''t settle');

-- Split mode: B pays A directly.
select pg_temp.as_user('0a');
update public.qadr_households set settle_mode = 'split' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.as_user('0b');
select pg_temp.expect((public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 25,
  to_user => '00000000-0000-0000-0000-00000000000a'))->>'from_user' = '00000000-0000-0000-0000-00000000000b', 'B pays A in split mode');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 25)$$, 'split mode needs a recipient');
select pg_temp.as_user('0a');
delete from public.qadr_household_settlements where created_by = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect((select count(*) from public.qadr_household_settlements) = 2, 'A can''t delete B''s settlement');
select pg_temp.as_user('0b');
delete from public.qadr_household_settlements where created_by = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect((select count(*) from public.qadr_household_settlements) = 1, 'B deletes their own settlement');
select pg_temp.as_user('0a');
-- Undoing keeps the transfer unless asked to remove it (20261218000600).
select public.qadr_household_delete_settlement(
  (select id from public.qadr_household_settlements where created_by = '00000000-0000-0000-0000-00000000000a'),
  remove_transfer => true);
select pg_temp.expect(not exists (select 1 from public.qadr_transactions where account_id = '20000000-0000-0000-0000-00000000000f'), 'undoing a reimbursement removes its transfer when asked');
reset role;
\echo ALL SHARED EXPENSE CHECKS PASSED
