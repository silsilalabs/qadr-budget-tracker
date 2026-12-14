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
 ('10000000-0000-0000-0000-000000000002','Euro home','EUR');
insert into public.qadr_accounts (id,name) values
 ('20000000-0000-0000-0000-000000000001','Wallet');
insert into public.qadr_categories (id,name) values
 ('40000000-0000-0000-0000-000000000001','Empty'),
 ('40000000-0000-0000-0000-000000000002','Used'),
 ('40000000-0000-0000-0000-000000000003','Personal'),
 ('40000000-0000-0000-0000-000000000004','Also empty');
insert into public.qadr_transactions (id,type,amount,account_id,category_id,date) values
 ('30000000-0000-0000-0000-000000000001','expense',99,'20000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',current_date);
insert into public.qadr_budgets (id,category_id,amount,start_month,end_month) values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',700,'2027-01','2027-03'),
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000003',420,'2027-04','2027-04');
reset role;
insert into public.qadr_household_members (household_id,user_id,role,status) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','editor','active'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','viewer','active');
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000001"},{"id":"40000000-0000-0000-0000-000000000002"}]',true,'10000000-0000-0000-0000-000000000001')$$,'23514','a used category fails the whole batch');
select pg_temp.expect((select count(*) from public.qadr_categories where id in
 ('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002')) = 2,'category batch rolls back the first move');
select pg_temp.fails($$update public.qadr_categories set household_owned = true, user_id = null, household_id = '10000000-0000-0000-0000-000000000001' where id = '40000000-0000-0000-0000-000000000002'$$,'42501','direct ownership updates remain forbidden');
select pg_temp.fails($$select public.qadr_consume_workspace_move('category','40000000-0000-0000-0000-000000000002',null,'10000000-0000-0000-0000-000000000001',true)$$,'42501','cannot use internal permits');
select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000001","name":"House groceries","color":"#123456"},{"id":"40000000-0000-0000-0000-000000000004","description":"Home supplies","color":"#123456"}]',true,'10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select count(*) from public.qadr_categories where id in
 ('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000004')) = 0,'moved records leave the old client namespace');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') where color = '#123456') = 2,'same ids are visible in the destination, with their latest edits');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000003","name":"house GROCERIES"}]',true,'10000000-0000-0000-0000-000000000001')$$,'23514','budget links keep their source category in place, even with edits');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004","name":" house GROCERIES "}]')$$,'23505','normalized duplicates fail on rename');
select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001');
select pg_temp.expect((select id = '50000000-0000-0000-0000-000000000001' and amount = 700 and start_month = '2027-01' and end_month = '2027-03'
  from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')),'budget move preserves id, amount and months');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',500,'2027-04',null);
select pg_temp.fails($$select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001')$$,'23P01','overlap in destination is rejected');
select pg_temp.fails($$select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001')$$,'42501','wrong-household category is rejected');
select pg_temp.fails(format('select public.qadr_move_workspace_budget(%L,%L,%L)','50000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',
 (public.qadr_save_owned_category('10000000-0000-0000-0000-000000000002','Foreign category')).id),'23514','different currency is rejected');
select pg_temp.as_user('0b');
select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004","name":"Supplies"}]');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004"}]',true,null)$$,'42501','editor cannot take an owned category private');
select pg_temp.fails($$select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000001',null,'40000000-0000-0000-0000-000000000003')$$,'42501','editor cannot take an owned budget private');
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004","name":"Changed"}]')$$,'42501','viewer cannot edit');
select pg_temp.as_user('0a');
select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000001',null,'40000000-0000-0000-0000-000000000003');
select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000004"}]',true,null);
select pg_temp.expect((select name = 'Supplies' and household_id is null and not household_owned
 from public.qadr_categories where id = '40000000-0000-0000-0000-000000000004'),'owner can bring an unused household category into their personal workspace');
select pg_temp.expect((select amount = 700 and household_id is null and not household_owned
 from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000001'),'owner can bring an owned budget into their personal workspace');
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000002'
 from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'),'private transaction retains its original category');
reset role;
select pg_temp.expect(not exists(select 1 from qadr_workspace_moves.permits),'no scoped permits survive');
