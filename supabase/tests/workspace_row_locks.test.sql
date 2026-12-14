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
create function pg_temp.table_locks() returns bigint language sql as $$
  select count(*) from pg_locks l join pg_class c on c.oid = l.relation
  where l.pid = pg_backend_pid() and l.locktype = 'relation'
    and l.mode in ('ShareRowExclusiveLock','ExclusiveLock','AccessExclusiveLock')
    and c.relname like 'qadr\_%' $$;
create function pg_temp.row_locked_by_me(cat uuid) returns boolean language sql security definer as $$
  select xmax::text = (txid_current() % 4294967296)::text from public.qadr_categories where id = cat $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id,name,currency) values ('10000000-0000-0000-0000-000000000001','Home','AED');
insert into public.qadr_accounts (id,name) values ('20000000-0000-0000-0000-000000000001','Wallet');
insert into public.qadr_categories (id,name) values
 ('40000000-0000-0000-0000-000000000001','Groceries'),
 ('40000000-0000-0000-0000-000000000002','Fuel'),
 ('40000000-0000-0000-0000-000000000003','Dining');
insert into public.qadr_budgets (id,category_id,amount,start_month,end_month) values
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',300,'2027-01','2027-03');
reset role;
insert into public.qadr_household_members (household_id,user_id,role,status) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','editor','active');
set role authenticated;
select pg_temp.as_user('0a');

begin;
select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000001","name":"Food"}]');
select pg_temp.expect(pg_temp.table_locks() = 0, 'renaming a category takes no table-wide lock');
select public.qadr_apply_category_batch('[{"id":"40000000-0000-0000-0000-000000000002"}]', true, '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.table_locks() = 0, 'moving a category takes no table-wide lock');
commit;
select pg_temp.expect((select household_owned and household_id = '10000000-0000-0000-0000-000000000001'
  from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') where id = '40000000-0000-0000-0000-000000000002'),
  'the move still lands in the household');
select pg_temp.expect((select name = 'Food' from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001'),
  'the rename still saves');

begin;
select public.qadr_move_workspace_budget('50000000-0000-0000-0000-000000000001', null, '40000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.table_locks() = 0, 'moving a budget takes no table-wide lock');
commit;
select pg_temp.expect((select category_id = '40000000-0000-0000-0000-000000000001' from public.qadr_budgets
  where id = '50000000-0000-0000-0000-000000000001'), 'the budget move still saves');

begin;
insert into public.qadr_transactions (type,amount,account_id,date,splits) values
 ('expense',40,'20000000-0000-0000-0000-000000000001',current_date,
  '[{"category_id":"40000000-0000-0000-0000-000000000003","amount":40}]');
select pg_temp.expect(pg_temp.row_locked_by_me('40000000-0000-0000-0000-000000000003'),
  'a split that points at a category locks that category row, though splits have no foreign key');
rollback;
insert into public.qadr_transactions (type,amount,account_id,date,splits) values
 ('expense',12,'20000000-0000-0000-0000-000000000001',current_date,'[{"category_id":"not-a-uuid","amount":12}]');
select pg_temp.expect(true, 'a split with a malformed category id still saves as before');
reset role;

select pg_temp.expect((select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where t.tgname = 'qadr_aa_lock_category_refs' and c.relname in ('qadr_transactions','qadr_recurring','qadr_budgets',
    'qadr_rules','qadr_captured_alerts','qadr_ml_examples','qadr_household_expenses')) = 7,
  'every category-linked table locks the category it points at');
select pg_temp.expect(not exists (
  select 1 from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relname in ('qadr_transactions','qadr_recurring','qadr_budgets','qadr_rules','qadr_captured_alerts','qadr_ml_examples','qadr_household_expenses')
    and not t.tgisinternal and (t.tgtype & 2) = 2 and (t.tgtype & 1) = 1
    and t.tgname < 'qadr_aa_lock_category_refs'), 'the lock runs before the other row triggers read the category');
\echo ALL WORKSPACE ROW LOCK CHECKS PASSED
