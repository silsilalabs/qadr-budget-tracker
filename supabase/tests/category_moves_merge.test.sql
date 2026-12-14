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
 ('00000000-0000-0000-0000-00000000000b','b@example.test');
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id,name,currency) values ('10000000-0000-0000-0000-000000000001','Home','AED');
insert into public.qadr_accounts (id,name,household_id,household_owned) values
 ('20000000-0000-0000-0000-000000000001','Wallet',null,false),
 ('20000000-0000-0000-0000-000000000002','Joint','10000000-0000-0000-0000-000000000001',true);
-- Household categories that already exist.
insert into public.qadr_categories (id,name) values
 ('41000000-0000-0000-0000-000000000001','Dining'),
 ('41000000-0000-0000-0000-000000000002','Mixed'),
 ('41000000-0000-0000-0000-000000000003','Spare');
select public.qadr_apply_category_batch(
 '[{"id":"41000000-0000-0000-0000-000000000001"},{"id":"41000000-0000-0000-0000-000000000002"},{"id":"41000000-0000-0000-0000-000000000003"}]',
 true,'10000000-0000-0000-0000-000000000001');
-- Personal categories with the same names, as an earlier move left behind.
insert into public.qadr_categories (id,name,color) values
 ('40000000-0000-0000-0000-000000000001','dining ','#112233'),
 ('40000000-0000-0000-0000-000000000002','Bills','#223344'),
 ('40000000-0000-0000-0000-000000000003','Mixed','#334455'),
 ('40000000-0000-0000-0000-000000000004','Spare','#445566');
insert into public.qadr_transactions (id,type,amount,account_id,category_id,date,payee) values
 ('30000000-0000-0000-0000-000000000001','expense',1000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','2026-12-01','Joint dinner'),
 ('30000000-0000-0000-0000-000000000002','income',2000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','2026-12-02','Dinner refund'),
 ('30000000-0000-0000-0000-000000000003','income',3000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002','2026-12-03','Bill refund'),
 ('30000000-0000-0000-0000-000000000004','expense',4000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000003','2026-12-04','Joint mixed'),
 ('30000000-0000-0000-0000-000000000005','expense',5000,'20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003','2026-12-05','Own mixed');
insert into public.qadr_recurring (id,name,amount,account_id,category_id) values
 ('60000000-0000-0000-0000-000000000001','Power',1000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002');
insert into public.qadr_rules (id,name,pattern,set_category_id) values
 ('70000000-0000-0000-0000-000000000001','Power','dewa','40000000-0000-0000-0000-000000000002');
reset role;
insert into public.qadr_household_members (household_id,user_id,role,status) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','editor','active');
set role authenticated;

select pg_temp.as_user('0a');
select pg_temp.expect((select (g->>'moving_transactions')::int = 2 and not (g->>'keeps_copy')::boolean
   and g->'merge_into'->>'id' = '41000000-0000-0000-0000-000000000001'
 from public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000001']::uuid[],
   '10000000-0000-0000-0000-000000000001') p, jsonb_array_elements(p->'categories') g),
 'preview says the category joins the household one of the same name, income included');
select pg_temp.expect((select (g->>'moving_transactions')::int = 1 and not (g->>'keeps_copy')::boolean
   and (g->>'recurring')::int = 1 and (g->>'rules')::int = 1 and g->'merge_into' is null
 from public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000002']::uuid[],
   '10000000-0000-0000-0000-000000000001') p, jsonb_array_elements(p->'categories') g),
 'recurring items and rules alone do not keep a personal copy');
select pg_temp.expect((select (g->>'keeps_copy')::boolean
 from public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000003']::uuid[],
   '10000000-0000-0000-0000-000000000001') p, jsonb_array_elements(p->'categories') g),
 'a category also used on a personal account keeps its personal side');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004"}]',true,'10000000-0000-0000-0000-000000000001')$$,
 '23505','without the switch a same-named category still clashes');

select public.qadr_apply_category_batch(
 '[{"id":"40000000-0000-0000-0000-000000000001"},{"id":"40000000-0000-0000-0000-000000000002"},{"id":"40000000-0000-0000-0000-000000000003"},{"id":"40000000-0000-0000-0000-000000000004"}]',
 true,'10000000-0000-0000-0000-000000000001',true);
reset role;
select pg_temp.expect(not exists (select 1 from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001'),
 'the personal category that joined is gone');
select pg_temp.expect((select count(*) = 2 from public.qadr_transactions
 where category_id = '41000000-0000-0000-0000-000000000001' and id in ('30000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002')),
 'its joint expense and income now use the household category');
select pg_temp.expect((select household_owned and name = 'Bills' from public.qadr_categories where id = '40000000-0000-0000-0000-000000000002'),
 'a category with nothing private left moves whole');
select pg_temp.expect(not exists (select 1 from public.qadr_categories where name = 'Bills' and not household_owned),
 'and leaves no personal copy');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000002' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000003'),
 'joint income moves with it');
select pg_temp.expect((select category_id is null from public.qadr_recurring where id = '60000000-0000-0000-0000-000000000001')
   and (select set_category_id is null from public.qadr_rules where id = '70000000-0000-0000-0000-000000000001'),
 'the recurring item and rule lose a category they cannot keep');
select pg_temp.expect((select not household_owned and name = 'Mixed' from public.qadr_categories where id = '40000000-0000-0000-0000-000000000003'),
 'a category used on both sides keeps its personal side');
select pg_temp.expect((select category_id = '41000000-0000-0000-0000-000000000002' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000004')
   and (select category_id = '40000000-0000-0000-0000-000000000003' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005'),
 'its joint expense joins the household one and its own expense stays');
select pg_temp.expect(not exists (select 1 from public.qadr_categories where id = '40000000-0000-0000-0000-000000000004'),
 'an unused category with the same name simply joins');
select pg_temp.expect((select sum(amount) = 15000 from public.qadr_transactions), 'no amounts change');
select pg_temp.expect(not exists (select 1 from public.qadr_owned_category_assignment_context), 'no assignment context survives');
select pg_temp.expect(not exists (select 1 from qadr_workspace_moves.permits), 'no move permits survive');
set role authenticated;

select pg_temp.as_user('0b');
select pg_temp.expect((select category_id = '41000000-0000-0000-0000-000000000001' from public.qadr_assign_owned_expense_category(
   '10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-000000000001')),
 'household income can be re-categorised with the household workflow');
select pg_temp.fails($$select public.qadr_assign_owned_expense_category('10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000005','41000000-0000-0000-0000-000000000001')$$,
 'P0002','a personal-account expense is still out of reach');
