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
create table fixture_codes (role text, code text);
grant all on fixture_codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values
 ('10000000-0000-0000-0000-000000000001','Home'),
 ('10000000-0000-0000-0000-000000000002','Other home');
insert into fixture_codes select 'editor', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
insert into fixture_codes select 'viewer', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into public.qadr_categories (id,name) values ('40000000-0000-0000-0000-000000000009','Personal');
insert into public.qadr_budgets (id,category_id,amount,start_month) values
 ('50000000-0000-0000-0000-000000000009','40000000-0000-0000-0000-000000000009',100,'2027-01');
reset role;
-- Disposable fixture only.
insert into public.qadr_categories (id,name,user_id,household_id,household_owned) values
 ('40000000-0000-0000-0000-000000000001','Groceries',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000002','Rent',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000003','Utilities',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000004','Groceries',null,'10000000-0000-0000-0000-000000000002',true);
set role authenticated;
select pg_temp.as_user('0a');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100,'2027-01');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',200,'2027-01');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',300,'2027-01');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000004',400,'2027-01');
create temp table ids as select category_id, id from public.qadr_budgets where false;
reset role;
insert into ids select category_id, id from public.qadr_budgets where household_owned;
grant select on ids to authenticated;
set role authenticated;

-- Editor orders and deletes.
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_codes where role = 'editor'));
select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array[(select id from ids where category_id = '40000000-0000-0000-0000-000000000003'),
        (select id from ids where category_id = '40000000-0000-0000-0000-000000000001')],
  array[1024, 2048]::float8[]);
select pg_temp.expect((select sort_order from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')
  where category_id = '40000000-0000-0000-0000-000000000003') = 1024,'editor sets a household budget position');
select pg_temp.expect((select sort_order is null from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')
  where category_id = '40000000-0000-0000-0000-000000000002'),'rows not named keep their position');
select pg_temp.fails($$select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array[(select id from ids where category_id = '40000000-0000-0000-0000-000000000001'),
        (select id from ids where category_id = '40000000-0000-0000-0000-000000000004')], array[1,2]::float8[])$$,
  'P0002','a budget from another household is not ordered');
select pg_temp.expect((select sort_order from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')
  where category_id = '40000000-0000-0000-0000-000000000001') = 2048,'a refused order changes nothing');
select pg_temp.fails($$select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array[(select id from ids where category_id = '40000000-0000-0000-0000-000000000001')], array[1,2]::float8[])$$,
  '22023','ids and positions must pair up');
select pg_temp.fails($$select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array[(select id from ids where category_id = '40000000-0000-0000-0000-000000000001')], array['NaN']::float8[])$$,
  '22023','NaN position is rejected');
select pg_temp.fails($$select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-000000000009']::uuid[], array[1]::float8[])$$,
  'P0002','a personal budget cannot be ordered through the household RPC');
select pg_temp.fails($$select public.qadr_delete_owned_budget('10000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000009')$$,
  'P0002','a personal budget cannot be deleted through the household RPC');
select pg_temp.fails($$select public.qadr_delete_owned_budget('10000000-0000-0000-0000-000000000001',
  (select id from ids where category_id = '40000000-0000-0000-0000-000000000004'))$$,
  'P0002','a budget from another household cannot be deleted');
select public.qadr_delete_owned_budget('10000000-0000-0000-0000-000000000001',
  (select id from ids where category_id = '40000000-0000-0000-0000-000000000002'));
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 2,'editor deletes a household budget');

-- Viewer and outsider are refused.
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_codes where role = 'viewer'));
select pg_temp.fails($$select public.qadr_delete_owned_budget('10000000-0000-0000-0000-000000000001',
  (select id from ids where category_id = '40000000-0000-0000-0000-000000000001'))$$,'42501','viewer cannot delete');
select pg_temp.fails($$select public.qadr_order_owned_budgets('10000000-0000-0000-0000-000000000001',
  array[(select id from ids where category_id = '40000000-0000-0000-0000-000000000001')], array[5]::float8[])$$,'42501','viewer cannot reorder');
select pg_temp.as_user('0d');
select pg_temp.fails($$select public.qadr_delete_owned_budget('10000000-0000-0000-0000-000000000001',
  (select id from ids where category_id = '40000000-0000-0000-0000-000000000001'))$$,'42501','outsider cannot delete');
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 2,'refused deletes changed nothing');
select pg_temp.expect((select amount from public.qadr_budgets where id = '50000000-0000-0000-0000-000000000009') = 100,'personal budget untouched');
reset role;
