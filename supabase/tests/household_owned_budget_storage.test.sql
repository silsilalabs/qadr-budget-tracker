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
create table fixture_budget_codes (role text, code text);
grant all on fixture_budget_codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values
 ('10000000-0000-0000-0000-000000000001','Home'),
 ('10000000-0000-0000-0000-000000000002','Other home');
insert into fixture_budget_codes select 'editor', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
insert into fixture_budget_codes select 'viewer', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into public.qadr_categories (id,name) values
 ('40000000-0000-0000-0000-000000000010','Groceries'),
 ('40000000-0000-0000-0000-000000000011','Rent'),
 ('40000000-0000-0000-0000-000000000012','Unusual old budget');
insert into public.qadr_budgets (id,category_id,amount,start_month,end_month) values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000010',5000,'2027-01','2027-03'),
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000011',10000,'2027-01',null),
 ('50000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000012',10000,'legacy value',null);
select public.qadr_share_budget('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select count(*) from public.qadr_budgets) = 3,'legacy personal and shared-in CRUD is unaffected by range constraints');
select pg_temp.expect((public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'enabled')::boolean,'owned budgets need no enrolment step');
reset role;
-- Disposable fixture only.
insert into public.qadr_categories (id,name,user_id,household_id,household_owned) values
 ('40000000-0000-0000-0000-000000000001','Groceries',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000002','Groceries',null,'10000000-0000-0000-0000-000000000002',true),
 ('40000000-0000-0000-0000-000000000003','December',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000004','Concurrent range',null,'10000000-0000-0000-0000-000000000001',true);
set role authenticated;
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_budget_codes where role = 'editor'));
select pg_temp.expect((public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'authorized editor sees write capability');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',4000,'2027-01','2027-03');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',4400,'2027-04');
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 2,'active editor creates adjacent periods in household namespace alongside personal namesake');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2027-03','2027-03')$$,'23P01','inclusive upper date cannot overlap');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2030-02','2030-04')$$,'23P01','open-ended period cannot overlap');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',100,'2026-12','2026-12');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',100,'2027-01','2027-01');
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001') where category_id = '40000000-0000-0000-0000-000000000003') = 2,'adjacent month budgets across year boundary are accepted');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2027-13','2027-13')$$,'23514','malformed month rejected before index');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2029-03','2029-02')$$,'23514','reversed period rejected');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000011',100,'2030-01')$$,'42501','explicitly shared personal category is not sufficient');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',100,'2030-01')$$,'42501','cross-household category rejected');
select pg_temp.expect((select count(*) from public.qadr_budgets) = 1,'legacy editor table list sees only shared-in rows');
select pg_temp.fails($$select public.qadr_share_budget((select id from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001') limit 1),null)$$,'42501','legacy share RPC cannot unshare owned budget');
select pg_temp.fails($$insert into public.qadr_budgets (category_id,amount,start_month,household_id)
  values ('40000000-0000-0000-0000-000000000001',100,'2030-01','10000000-0000-0000-0000-000000000001')$$,'42501','legacy direct write rejects owned category links');
select pg_temp.fails($$insert into public.qadr_budgets (category_id,amount,start_month,household_id,user_id,household_owned)
  values ('40000000-0000-0000-0000-000000000001',100,'2030-01','10000000-0000-0000-0000-000000000001',null,true)$$,'42501','authorized editor still cannot direct insert owned records');
with prior as materialized (select * from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001') where amount = 4000),
changed as (select r.* from prior cross join lateral public.qadr_save_owned_budget(prior.household_id,prior.category_id,4200,prior.start_month,prior.end_month,prior.id) r)
select pg_temp.expect((select changed.id = prior.id and changed.created = prior.created and changed.amount = 4200 from changed,prior),'owned edit keeps ID and creation time');
with old as materialized (select id from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001') where amount = 4200),
changed as (update public.qadr_budgets set amount = 1 from old where public.qadr_budgets.id = old.id returning public.qadr_budgets.id)
select pg_temp.expect(not exists(select 1 from changed),'legacy direct edit cannot reach owned row');
with old as materialized (select id from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001') where amount = 4200),
changed as (delete from public.qadr_budgets using old where public.qadr_budgets.id = old.id returning public.qadr_budgets.id)
select pg_temp.expect(not exists(select 1 from changed),'legacy direct delete cannot reach owned row');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001',null);
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_budget_codes where role = 'viewer'));
select pg_temp.expect(not (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'viewer capability is read-only');
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 4,'viewer can still read budgets after editor account deleted');
select pg_temp.fails($$select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2026-01')$$,'42501','viewer cannot write');
select pg_temp.as_user('0d');
select pg_temp.fails($$select * from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')$$,'42501','outsider cannot read owned budgets');
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_budgets) = 3,'legacy owner still sees only original personal/shared rows');
update public.qadr_budgets set amount = 6000 where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.expect((select amount from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000001') = 6000,'personal edit works with same-name date overlap');
select public.qadr_share_budget('50000000-0000-0000-0000-000000000002',null);
select pg_temp.expect((select household_id is null from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000002'),'legacy unshare still works');
delete from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000003';
select pg_temp.expect((select count(*) from public.qadr_budgets) = 2,'legacy personal delete still works');
select pg_temp.fails($$delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'$$,'23514','legacy teardown cannot remove owned budget and category history');
reset role;
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.fails($$update public.qadr_households set currency = 'USD' where id = '10000000-0000-0000-0000-000000000001'$$,'23514','owned amounts cannot be reinterpreted by changing household currency');
update public.qadr_households set currency = 'USD' where id = '10000000-0000-0000-0000-000000000002';
select pg_temp.expect((public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000002')->>'currency') = 'USD','capability uses household currency, not member reporting currency');
select pg_temp.fails($$select public.qadr_save_owned_budget_in_currency('10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002',500,'AED','2027-02','2027-02')$$,'23514','stale currency form fails before creating first budget');
select pg_temp.expect((public.qadr_save_owned_budget_in_currency('10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002',500,'USD','2027-02','2027-02')).amount = 500,'currency-matched UI save writes in correct minor units');
reset role;
