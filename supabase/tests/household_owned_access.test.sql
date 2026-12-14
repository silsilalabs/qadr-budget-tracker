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

-- Household-owned categories, budgets and expense assignment follow
-- membership and role alone, with no pilot switch or allowlist in between.
insert into auth.users (id,email) values
 ('00000000-0000-0000-0000-00000000000a','a@example.test'),
 ('00000000-0000-0000-0000-00000000000b','b@example.test'),
 ('00000000-0000-0000-0000-00000000000c','c@example.test'),
 ('00000000-0000-0000-0000-00000000000d','d@example.test'),
 ('00000000-0000-0000-0000-00000000000e','e@example.test');
create table fixture_access_codes (recipient text, code text);
grant all on fixture_access_codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id,name) values
 ('10000000-0000-0000-0000-000000000001','Home'),
 ('10000000-0000-0000-0000-000000000002','Cabin');
insert into fixture_access_codes select 'b', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
insert into fixture_access_codes select 'c', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into fixture_access_codes select 'd', public.qadr_household_invite('10000000-0000-0000-0000-000000000002','editor')->>'invite_code';
insert into fixture_access_codes select 'e', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor','e@example.test')->>'invite_code';
select pg_temp.fails($$select public.qadr_owned_household_enabled('10000000-0000-0000-0000-000000000001','categories')$$,'42501','private helper is not client-callable');
insert into public.qadr_accounts (id,name,household_id,household_owned) values
 ('20000000-0000-0000-0000-000000000001','Home account','10000000-0000-0000-0000-000000000001',true),
 ('20000000-0000-0000-0000-000000000002','Cabin account','10000000-0000-0000-0000-000000000002',true);
insert into public.qadr_transactions (id,type,amount,account_id,date) values
 ('30000000-0000-0000-0000-000000000001','expense',500,'20000000-0000-0000-0000-000000000001',current_date),
 ('30000000-0000-0000-0000-000000000002','expense',500,'20000000-0000-0000-0000-000000000002',current_date);
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean
  and (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_assign_expenses')::boolean
  and (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,
  'a new household owner gets every capability with no enrolment step');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_access_codes where recipient = 'b'));
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_assign_expenses')::boolean and
  (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'an editor gets write capabilities');
select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','Home category');
with category as materialized (select id from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001'))
select pg_temp.expect((select (public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001',id)).category_id = id from category),'editor assignment succeeds');
with category as materialized (select id from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001'))
select pg_temp.expect((select (public.qadr_save_owned_budget_in_currency('10000000-0000-0000-0000-000000000001',id,600,'AED','2028-01')).category_id = id from category),'editor currency-aware budget save succeeds');
select pg_temp.fails($$select public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000002')$$,'42501','membership in one household cannot access another');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_access_codes where recipient = 'c'));
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 1
  and not (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'a viewer can read but not write');
select pg_temp.fails($$select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','Viewer write')$$,'42501','a viewer cannot use the category writer');
select pg_temp.as_user('0d');
select public.qadr_household_join((select code from fixture_access_codes where recipient = 'd'));
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000002')->>'can_write')::boolean,'an editor of the second household can write there');
select pg_temp.fails($$select * from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')$$,'42501','other-household membership cannot read the category list');
select pg_temp.fails($$select * from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')$$,'42501','other-household membership cannot read the budget list');
select pg_temp.as_user('0e');
select pg_temp.fails($$select public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')$$,'42501','an unaccepted invite grants no capabilities');
select pg_temp.fails($$select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','No pending writes')$$,'42501','an unaccepted invite cannot write');
select pg_temp.expect(public.qadr_can_roundtrip_portable_backup(),'a pending invite does not affect JSON backup');
reset role;
\echo ALL HOUSEHOLD OWNED ACCESS CHECKS PASSED
