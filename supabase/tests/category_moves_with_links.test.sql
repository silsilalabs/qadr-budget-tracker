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
 ('00000000-0000-0000-0000-00000000000c','c@example.test');
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id,name,currency) values
 ('10000000-0000-0000-0000-000000000001','Home','AED'),
 ('10000000-0000-0000-0000-000000000002','Other home','AED');
insert into public.qadr_accounts (id,name,household_id,household_owned) values
 ('20000000-0000-0000-0000-000000000001','Wallet',null,false),
 ('20000000-0000-0000-0000-000000000002','Joint','10000000-0000-0000-0000-000000000001',true),
 ('20000000-0000-0000-0000-000000000003','Other joint','10000000-0000-0000-0000-000000000002',true);
insert into public.qadr_categories (id,name,color) values
 ('40000000-0000-0000-0000-000000000001','Groceries','#112233'),
 ('40000000-0000-0000-0000-000000000002','Fuel','#223344'),
 ('40000000-0000-0000-0000-000000000003','Gifts','#334455');
insert into public.qadr_transactions (id,type,amount,account_id,category_id,date,payee) values
 ('30000000-0000-0000-0000-000000000001','expense',1000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','2026-12-01','Joint shop'),
 ('30000000-0000-0000-0000-000000000002','income',2000,'20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026-12-02','Own refund'),
 ('30000000-0000-0000-0000-000000000003','expense',3000,'20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026-12-03','Own shop'),
 ('30000000-0000-0000-0000-000000000006','expense',6000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002','2026-12-06','Joint fuel'),
 ('30000000-0000-0000-0000-000000000007','expense',7000,'20000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000003','2026-12-07','Other home gift');
insert into public.qadr_transactions (id,type,amount,account_id,category_id,date,payee,share_household_id,share_amount) values
 ('30000000-0000-0000-0000-000000000004','expense',4000,'20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','2026-12-04','Own shop for home','10000000-0000-0000-0000-000000000001',2000);
insert into public.qadr_transactions (id,type,amount,account_id,date,payee,splits) values
 ('30000000-0000-0000-0000-000000000005','expense',5000,'20000000-0000-0000-0000-000000000002','2026-12-05','Split shop',
  '[{"category_id":"40000000-0000-0000-0000-000000000001","amount":3000},{"category_id":null,"amount":2000}]');
insert into public.qadr_budgets (id,category_id,amount,start_month) values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',9000,'2026-12');
insert into public.qadr_recurring (id,name,amount,account_id,category_id) values
 ('60000000-0000-0000-0000-000000000001','Weekly shop',1000,'20000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001');
insert into public.qadr_rules (id,name,pattern,set_category_id) values
 ('70000000-0000-0000-0000-000000000001','Shops','shop','40000000-0000-0000-0000-000000000001');
-- Turned on after the expenses exist: pointing them at the copy must not share them.
update public.qadr_categories set share_mode = 'always', share_household_id = '10000000-0000-0000-0000-000000000001', share_percent = 50
 where id = '40000000-0000-0000-0000-000000000001';
reset role;
insert into public.qadr_household_members (household_id,user_id,role,status) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','editor','active'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','viewer','active');
set role authenticated;

select pg_temp.as_user('0a');
select pg_temp.expect((select category_id is null from public.qadr_household_expenses where transaction_id = '30000000-0000-0000-0000-000000000004'),
 'a personal category is not shown on the shared expense before the move');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000001"}]',true,'10000000-0000-0000-0000-000000000001')$$,
 '23514','a used category still needs the explicit take-linked switch');

-- Preview
select pg_temp.expect((select (p->>'moving_transactions')::int = 3 and (p->>'staying_transactions')::int = 2
   and jsonb_array_length(p->'transactions') = 3
   and (select array_agg(x->>'payee' order by x->>'date' desc) from jsonb_array_elements(p->'transactions') x)
       = array['Joint fuel','Own shop for home','Joint shop']
 from public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002']::uuid[],
   '10000000-0000-0000-0000-000000000001') p),
 'preview counts and lists the expenses that would move, newest first');
select pg_temp.expect((select (g->>'moving_transactions')::int = 2 and (g->>'staying_transactions')::int = 2
   and (g->>'staying_splits')::int = 1 and (g->>'budgets')::int = 1 and (g->>'recurring')::int = 1
   and (g->>'rules')::int = 1 and (g->>'sharing')::boolean
 from public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000001']::uuid[],
   '10000000-0000-0000-0000-000000000001') p, jsonb_array_elements(p->'categories') g),
 'preview names what stays behind for each category');
select pg_temp.expect((select (p->>'moving_transactions')::int = 0 from public.qadr_preview_category_move(
   array['40000000-0000-0000-0000-000000000003']::uuid[],'10000000-0000-0000-0000-000000000001') p),
 'expenses on another household account do not move');
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000001']::uuid[],'10000000-0000-0000-0000-000000000001')$$,
 '42501','nobody previews another person''s categories');
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_preview_category_move(array['40000000-0000-0000-0000-000000000003']::uuid[],'10000000-0000-0000-0000-000000000001')$$,
 '42501','a viewer cannot preview a move into the household');

-- Move
select pg_temp.as_user('0a');
select public.qadr_apply_category_batch(
 '[{"id":"40000000-0000-0000-0000-000000000001"},{"id":"40000000-0000-0000-0000-000000000002","name":"Car fuel"}]',
 true,'10000000-0000-0000-0000-000000000001',true);
reset role;
select pg_temp.expect((select household_owned and household_id = '10000000-0000-0000-0000-000000000001' and user_id is null
   and name = 'Groceries' and share_mode = 'never' and share_household_id is null
 from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001'),
 'the category keeps its id in the household, with sharing off');
select pg_temp.expect((select household_owned and name = 'Car fuel' from public.qadr_categories where id = '40000000-0000-0000-0000-000000000002'),
 'a second category moves with its edit');
create temp table copy_of as select id from public.qadr_categories
 where not household_owned and user_id = '00000000-0000-0000-0000-00000000000a' and name = 'Groceries';
select pg_temp.expect((select count(*) = 1 from copy_of), 'one personal copy keeps the old name');
select pg_temp.expect((select color = '#112233' and share_mode = 'always' and share_percent = 50
   and share_household_id = '10000000-0000-0000-0000-000000000001'
 from public.qadr_categories where id = (select id from copy_of)),'the copy keeps colour and sharing setting');
select pg_temp.expect(not exists (select 1 from public.qadr_categories where name in ('Fuel','Car fuel') and not household_owned),
 'no copy is made when everything goes along');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000001' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'),
 'a joint account expense moves with the category');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000001' and share_household_id = '10000000-0000-0000-0000-000000000001'
   and share_amount = 2000 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000004'),
 'a personal expense already shared with the household moves, share unchanged');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000001' and amount = 2000 and status = 'open'
 from public.qadr_household_expenses where transaction_id = '30000000-0000-0000-0000-000000000004'),
 'its shared row now shows the household category');
select pg_temp.expect((select category_id = (select id from copy_of) from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002'),
 'income on a personal account stays in the personal copy');
select pg_temp.expect((select category_id = (select id from copy_of) and share_household_id is null
 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000003'),
 'a private expense stays in the personal copy and is not shared');
select pg_temp.expect((select splits->0->>'category_id' = (select id from copy_of)::text and splits->1->>'category_id' is null
   and (splits->0->>'amount')::int = 3000 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005'),
 'split lines point at the copy and keep their amounts');
select pg_temp.expect((select category_id = (select id from copy_of) and not household_owned from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000001'),
 'the personal budget stays personal on the copy');
select pg_temp.expect((select category_id = (select id from copy_of) from public.qadr_recurring where id = '60000000-0000-0000-0000-000000000001'),
 'the recurring item stays on the copy');
select pg_temp.expect((select set_category_id = (select id from copy_of) from public.qadr_rules where id = '70000000-0000-0000-0000-000000000001'),
 'the rule stays on the copy');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000002' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000006'),
 'the joint fuel expense moves too');
select pg_temp.expect((select sum(amount) = 28000 from public.qadr_transactions), 'no amounts change');
select pg_temp.expect(not exists (select 1 from qadr_workspace_moves.permits),'no scoped permits survive');
set role authenticated;

select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) = 2 from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')),
 'household members see the moved categories');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000002' from public.qadr_assign_owned_expense_category(
   '10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002')),
 'a moved expense can be reassigned with the household workflow');
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) = 1 from public.qadr_categories where name = 'Groceries'),
 'the old client view shows only the personal copy');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000001"}]',true,null,true)$$,
 '23514','a household category in use still cannot leave with its links');
select pg_temp.as_user('0c');
insert into public.qadr_categories (id,name) values ('40000000-0000-0000-0000-000000000009','Viewer things');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000009"}]',true,'10000000-0000-0000-0000-000000000001',true)$$,
 '42501','the destination still needs an editor role');
