\set ON_ERROR_STOP 1
create function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.fails(q text, code text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then
     if sqlstate <> code then raise; end if; raise notice 'ok: %', what; return;
     end; raise exception 'FAILED: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-00000000000a','a@example.test'),
 ('00000000-0000-0000-0000-00000000000b','b@example.test'),
 ('00000000-0000-0000-0000-00000000000c','c@example.test'),
 ('00000000-0000-0000-0000-00000000000d','d@example.test');
create table fixture_assignment_codes (role text, code text);
grant all on fixture_assignment_codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values
 ('10000000-0000-0000-0000-000000000001','Home'),
 ('10000000-0000-0000-0000-000000000002','Other home');
insert into fixture_assignment_codes select 'editor', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
insert into fixture_assignment_codes select 'viewer', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into public.qadr_categories (id,name) values ('40000000-0000-0000-0000-000000000010','Private groceries');
insert into public.qadr_accounts (id, name, household_id, household_owned) values
 ('20000000-0000-0000-0000-000000000001','Joint','10000000-0000-0000-0000-000000000001',true),
 ('20000000-0000-0000-0000-000000000002','Other joint','10000000-0000-0000-0000-000000000002',true),
 ('20000000-0000-0000-0000-000000000003','Shared in but private','10000000-0000-0000-0000-000000000001',false),
 ('20000000-0000-0000-0000-000000000004','Private',null,false);
insert into public.qadr_transactions (id,type,amount,account_id,date,payee) values
 ('30000000-0000-0000-0000-000000000001','expense',500,'20000000-0000-0000-0000-000000000001',current_date,'same-home expense'),
 ('30000000-0000-0000-0000-000000000002','expense',600,'20000000-0000-0000-0000-000000000002',current_date,'other-home expense'),
 ('30000000-0000-0000-0000-000000000003','expense',700,'20000000-0000-0000-0000-000000000003',current_date,'shared-in personal expense'),
 ('30000000-0000-0000-0000-000000000004','expense',800,'20000000-0000-0000-0000-000000000004',current_date,'private expense'),
 ('30000000-0000-0000-0000-000000000005','income',900,'20000000-0000-0000-0000-000000000001',current_date,'an income');
insert into public.qadr_transactions (id,type,amount,account_id,date,payee,splits) values
 ('30000000-0000-0000-0000-000000000006','expense',100,'20000000-0000-0000-0000-000000000001',current_date,'split expense','[{"category_id":null,"amount":100}]');
insert into public.qadr_transactions (id,type,amount,account_id,to_account_id,date) values
 ('30000000-0000-0000-0000-000000000007','transfer',100,'20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004',current_date);
reset role;
-- Only this disposable fixture inserts these owned rows.
insert into public.qadr_categories (id,name,user_id,household_id,household_owned) values
 ('40000000-0000-0000-0000-000000000001','Groceries',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000002','Groceries',null,'10000000-0000-0000-0000-000000000002',true),
 ('40000000-0000-0000-0000-000000000003','Eating out',null,'10000000-0000-0000-0000-000000000001',true);
set role authenticated;
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_assignment_codes where role = 'editor'));
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_assign_expenses')::boolean,'active same-home editor gets assignment capability');
with previous as materialized (select t.* from public.qadr_transactions t where t.id = '30000000-0000-0000-0000-000000000001'),
result as (select r.* from previous t cross join lateral public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001',t.id,'40000000-0000-0000-0000-000000000001') r)
select pg_temp.expect((select previous.id = result.id and previous.user_id = result.user_id and previous.created = result.created
  and previous.amount = result.amount and previous.account_id = result.account_id and previous.payee = result.payee
  and result.category_id = '40000000-0000-0000-0000-000000000001' from previous,result),'editor assigns an existing expense in place and preserves other identity/value fields');
select pg_temp.fails($$insert into public.qadr_owned_category_assignment_context values
  (pg_current_xact_id(),pg_backend_pid(),'30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',null)$$,'42501','legacy role cannot manufacture an authorization');
select pg_temp.fails($$update public.qadr_transactions set category_id = null where id = '30000000-0000-0000-0000-000000000001'$$,'23514','legacy direct reassign cannot remove an owned category');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000001","category_id":null}]')$$,'23514','legacy bulk definer cannot remove an owned category');
select pg_temp.fails($$update public.qadr_transactions set splits = '[{"category_id":null,"amount":500}]' where id = '30000000-0000-0000-0000-000000000001'$$,'23514','legacy split creation cannot bypass owned assignment');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002')$$,'42501','a same-name category in another household cannot be assigned');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000001' from public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000001')),'household income can use this workflow too');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000006','40000000-0000-0000-0000-000000000001')$$,'23514','split expenses stay gated');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000007','40000000-0000-0000-0000-000000000001')$$,'23514','transfer legs stay gated');
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001')$$,'P0002','even an owner cannot cross household boundaries');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000001')$$,'P0002','explicitly shared-in personal account is not household owned');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-000000000001')$$,'P0002','even owner cannot use household assignment on their personal expense');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000010')$$,'42501','legacy personal category cannot be assigned via special workflow');
select pg_temp.fails($$update public.qadr_transactions set account_id = '20000000-0000-0000-0000-000000000004' where id = '30000000-0000-0000-0000-000000000001'$$,'23514','legacy move to personal account cannot keep household category');
select pg_temp.fails($$update public.qadr_transactions set account_id = '20000000-0000-0000-0000-000000000002' where id = '30000000-0000-0000-0000-000000000001'$$,'23514','legacy move to another owned account cannot keep household category');
update public.qadr_transactions set notes = 'legacy note' where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect((select notes = 'legacy note' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'),'legacy unrelated edit still works');
select pg_temp.expect((public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003')).category_id = '40000000-0000-0000-0000-000000000003','explicit same-household reassignment works');
select pg_temp.expect((public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001')).category_id is null,'explicit unlink preserves expense for legacy management');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_assignment_codes where role = 'viewer'));
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001')$$,'42501','viewer cannot assign even when enabled');
select pg_temp.as_user('0d');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001')$$,'42501','outsider has no access even when enabled');
reset role;
select pg_temp.expect(not exists(select 1 from public.qadr_owned_category_assignment_context),'scoped authorization is cleaned up after writes');
