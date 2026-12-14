\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.conflict(q text, what text) returns void language plpgsql as
  $$ begin begin execute q;
     exception when unique_violation then
       if sqlerrm not like 'An account with that name%' then raise; end if;
       raise notice 'ok: %', what; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.expect(qadr_account_integrity.name_key(U&'\FEFF\2000CAFE\0301\00A0') = U&'caf\00E9', 'explicit JS trim, lowercase and NFC match');
select pg_temp.expect(qadr_account_integrity.name_key(U&'\0130') = U&'i\0307', 'locale-independent dotted-I lowercase');
select pg_temp.expect(qadr_account_integrity.name_key(U&'\039F\03A3') = U&'\03BF\03C2', 'contextual final-sigma lowercase');
select pg_temp.expect(not has_schema_privilege('authenticated', 'qadr_account_integrity', 'USAGE'), 'claims are private');

set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 2, 'migration preserves duplicate IDs');
update public.qadr_accounts set opening_balance = 52500 where id = '20000000-0000-0000-0000-000000000001';
update public.qadr_accounts set name = U&'\00A0Caf\00E9' where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.conflict($sql$insert into public.qadr_accounts (name) values (U&'CAFE\0301')$sql$, 'new personal names cannot collide with legacy ones');
select pg_temp.as_user('0b');
insert into public.qadr_accounts (name) values (U&'CAF\00C9');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 1, 'another owner can use the same name');

select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Test home');
insert into public.qadr_accounts (id, name, household_id, household_owned)
  values ('20000000-0000-0000-0000-000000000003', U&'Caf\00E9', '10000000-0000-0000-0000-000000000001', true);
select pg_temp.conflict($sql$insert into public.qadr_accounts (name, household_id, household_owned)
  values (U&'  CAFE\0301 ', '10000000-0000-0000-0000-000000000001', true)$sql$, 'joint scope accepts personal same name, not a second joint one');
select public.qadr_share_account('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');
select pg_temp.conflict($sql$select public.qadr_account_give_to_household('20000000-0000-0000-0000-000000000001')$sql$, 'Give rejects an occupied joint name');
select public.qadr_share_account('20000000-0000-0000-0000-000000000001', null);
select pg_temp.conflict($sql$select public.qadr_account_return_to_member('20000000-0000-0000-0000-000000000003',
   (select id from public.qadr_household_members where user_id = auth.uid() and status = 'active'))$sql$, 'Return rejects an occupied personal name');

insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, date)
  values ('30000000-0000-0000-0000-000000000001', 'transfer', 1200,
    '20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', current_date);
select pg_temp.conflict($sql$delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'$sql$, 'dissolution collision rolls back');
select pg_temp.expect((select household_owned and household_id = '10000000-0000-0000-0000-000000000001' and user_id = auth.uid()
  from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000003'), 'failed dissolution retains original ownership');
select pg_temp.expect(exists (select 1 from public.qadr_households where id = '10000000-0000-0000-0000-000000000001')
  and exists (select 1 from public.qadr_household_members where household_id = '10000000-0000-0000-0000-000000000001'
    and user_id = auth.uid() and status = 'active'), 'failed dissolution retains household and membership');
select pg_temp.expect(exists (select 1 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001' and type = 'transfer'
  and account_id = '20000000-0000-0000-0000-000000000001' and to_account_id = '20000000-0000-0000-0000-000000000003'
  and amount = 1200), 'failed dissolution retains transaction ID, endpoints and amount');
select pg_temp.conflict($sql$select public.qadr_household_leave('10000000-0000-0000-0000-000000000001', null)$sql$, 'last-member legacy leave has the same atomic guard');

update public.qadr_accounts set name = 'Renamed joint' where id = '20000000-0000-0000-0000-000000000003';
select public.qadr_account_return_to_member('20000000-0000-0000-0000-000000000003',
  (select id from public.qadr_household_members where user_id = auth.uid() and status = 'active'));
select public.qadr_account_give_to_household('20000000-0000-0000-0000-000000000003');
delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.expect((select not household_owned and household_id is null and name = 'Renamed joint'
  from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000003'), 'successful Return and Give preserve ID; dissolution works after explicit rename');
select pg_temp.expect(exists (select 1 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'
  and to_account_id = '20000000-0000-0000-0000-000000000003' and amount = 1200), 'transaction remains linked after successful dissolution');

delete from public.qadr_accounts where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.conflict($sql$insert into public.qadr_accounts (name) values (U&'Caf\00E9')$sql$, 'deleting one legacy duplicate retains the other reservation');
update public.qadr_accounts set name = 'Personal renamed' where id = '20000000-0000-0000-0000-000000000001';
insert into public.qadr_accounts (name) values (U&'Caf\00E9');
select pg_temp.expect((select count(*) from public.qadr_accounts where name = U&'Caf\00E9') = 1, 'renaming the last legacy duplicate frees its name');

reset role;
\echo ALL ACCOUNT NAME CHECKS PASSED
