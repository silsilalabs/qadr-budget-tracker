\set ON_ERROR_STOP 1
create function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.fails(q text, code text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then
     if sqlstate <> code then raise; end if;
     raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'editor@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select 'editor', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'viewer', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A current');
insert into public.qadr_accounts (id, name, household_id, household_owned)
  values ('20000000-0000-0000-0000-00000000000f', 'Joint', '10000000-0000-0000-0000-000000000001', true);
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000a2', 'A USD', 'USD');

select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where role = 'editor'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B current');
insert into public.qadr_recurring (id, name, type, account_id, to_account_id, amount)
  values ('40000000-0000-0000-0000-000000000002','B regular','transfer',
    '20000000-0000-0000-0000-0000000000b1','20000000-0000-0000-0000-00000000000f',5000);
select pg_temp.expect(true, 'editor can schedule own-to-joint transfers');
select pg_temp.fails($$insert into public.qadr_recurring (name,type,account_id,to_account_id)
  values ('wrong source','transfer','20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000f')$$,'42501','editor cannot schedule another member private account');

select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'viewer'));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000c1', 'C current');
select pg_temp.fails($$insert into public.qadr_recurring (name,type,account_id,to_account_id)
  values ('view only','transfer','20000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-00000000000f')$$,'42501','viewer cannot schedule own-to-joint transfers');
select pg_temp.expect((select count(*) from public.qadr_recurring) = 0, 'viewer cannot read editor schedule');

select pg_temp.as_user('0d');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000d1', 'D current');
select pg_temp.fails($$insert into public.qadr_recurring (name,type,account_id,to_account_id)
  values ('not a member','transfer','20000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-00000000000f')$$,'42501','nonmember cannot schedule into Joint');
select pg_temp.expect((select count(*) from public.qadr_recurring) = 0, 'nonmember cannot read member schedules');

select pg_temp.as_user('0a');
insert into public.qadr_recurring (id,name,type,account_id,to_account_id,amount,start_date)
  values ('40000000-0000-0000-0000-000000000001','A regular','transfer',
    '20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000f',5000,'2026-12-01');
select pg_temp.expect((select count(*) from public.qadr_recurring) = 1, 'owner can schedule and sees only own schedules');
select pg_temp.fails($$insert into public.qadr_recurring (name,type,account_id,to_account_id)
  values ('self','transfer','20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a1')$$,'23514','same account is rejected');
select pg_temp.fails($$insert into public.qadr_recurring (name,type,account_id,to_account_id)
  values ('FX','transfer','20000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-00000000000f')$$,'23514','different-currency schedule is rejected');

insert into public.qadr_transactions (id,type,amount,account_id,to_account_id,date) values
 ('30000000-0000-0000-0000-000000000001','transfer',5000,'20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000f','2026-12-01'),
 ('30000000-0000-0000-0000-000000000002','transfer',5000,'20000000-0000-0000-0000-00000000000f','20000000-0000-0000-0000-0000000000a1','2026-12-01'),
 ('30000000-0000-0000-0000-000000000003','transfer',5000,'20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-00000000000f','2026-12-01'),
 ('30000000-0000-0000-0000-000000000004','transfer',5000,'20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a2','2026-12-01');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
  values ('40000000-0000-0000-0000-000000000001','2026-12-01','30000000-0000-0000-0000-000000000002')$$,'23514','reversed transfer cannot link');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
  values ('40000000-0000-0000-0000-000000000001','2026-12-01','30000000-0000-0000-0000-000000000004')$$,'23514','wrong receiving account cannot link');

insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
  values ('40000000-0000-0000-0000-000000000001','2026-12-01','30000000-0000-0000-0000-000000000001');
select pg_temp.expect((select count(*) from public.qadr_transactions) = 4, 'linking does not create a transaction');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id,transfer_link)
  values ('40000000-0000-0000-0000-000000000001','2026-12-01','30000000-0000-0000-0000-000000000003',false)$$,'23505','duplicate occurrence cannot link, even forcing false');
select pg_temp.fails($$insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
  values ('40000000-0000-0000-0000-000000000001','2027-01-01','30000000-0000-0000-0000-000000000001')$$,'23505','one transfer cannot confirm twice');
select pg_temp.fails($$update public.qadr_recurring set account_id=to_account_id,to_account_id=account_id
  where id='40000000-0000-0000-0000-000000000001'$$,'23514','linked schedule cannot move both ends away from its history');
select pg_temp.fails($$update public.qadr_recurring set type='expense', to_account_id=null
  where id='40000000-0000-0000-0000-000000000001'$$,'23514','linked schedule type cannot be changed');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a3', 'A new card');
update public.qadr_recurring set account_id='20000000-0000-0000-0000-0000000000a3'
  where id='40000000-0000-0000-0000-000000000001';
select pg_temp.expect(
  (select account_id from public.qadr_recurring where id='40000000-0000-0000-0000-000000000001')
    = '20000000-0000-0000-0000-0000000000a3'
  and (select count(*) from public.qadr_recurring_occurrences
       where recurring_id='40000000-0000-0000-0000-000000000001') = 1,
  'linked schedule can move its source account and keeps its history');
update public.qadr_recurring_occurrences set match_reason='still valid'
  where recurring_id='40000000-0000-0000-0000-000000000001';
select pg_temp.expect(true, 'history from the old account can still be edited');
insert into public.qadr_transactions (id,type,amount,account_id,to_account_id,date) values
 ('30000000-0000-0000-0000-000000000005','transfer',5000,'20000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-00000000000f','2027-01-01');
insert into public.qadr_recurring_occurrences (recurring_id,occurrence_date,transaction_id)
  values ('40000000-0000-0000-0000-000000000001','2027-01-01','30000000-0000-0000-0000-000000000005');
select pg_temp.expect(true, 'moved schedule links transfers from its new account');
update public.qadr_recurring set account_id='20000000-0000-0000-0000-0000000000a1'
  where id='40000000-0000-0000-0000-000000000001';
select pg_temp.fails($$update public.qadr_transactions set account_id=to_account_id,to_account_id=account_id
  where id='30000000-0000-0000-0000-000000000001'$$,'23514','linked transaction accounts cannot be changed');
-- Bulk review links existing history without rewriting the schedule start or ledger.
insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, payee)
select 'transfer', 5000,
  '20000000-0000-0000-0000-0000000000a1'::uuid,
  '20000000-0000-0000-0000-00000000000f'::uuid,
  (date '2026-12-01' - make_interval(months => n))::date, 'Bulk loan history fixture'
from generate_series(1, 42) n;
insert into public.qadr_recurring_occurrences
  (recurring_id, occurrence_date, transaction_id, match_source, match_reason)
select '40000000-0000-0000-0000-000000000001'::uuid, date, id, 'manual', 'Linked from transfer payment history'
from public.qadr_transactions where payee='Bulk loan history fixture';
select pg_temp.expect(
  (select count(*) from public.qadr_recurring_occurrences
   where recurring_id='40000000-0000-0000-0000-000000000001'
     and occurrence_date < date '2026-12-01' and transfer_link) = 42,
  'the server accepts all 42 distinct historical payment links as one batch');
select pg_temp.expect(
  (select start_date from public.qadr_recurring where id='40000000-0000-0000-0000-000000000001') = date '2026-12-01'
  and (select count(*) from public.qadr_transactions) = 47,
  'bulk linking does not change the scheduled start or create another transaction');
insert into public.qadr_recurring(name,type,account_id,amount) values
  ('Existing expense flow', 'expense', '20000000-0000-0000-0000-0000000000a1', 100),
  ('Existing income flow', 'income', '20000000-0000-0000-0000-0000000000a1', 100);
select pg_temp.expect((select count(*) from public.qadr_recurring where to_account_id is null) = 2,
  'income and expense still save without destination');

reset role;
do $$ begin raise notice 'PASSED: recurring transfer schedule permissions and links'; end $$;
