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
 ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
 ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
 ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
 ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
create table fixture_category_codes (role text, code text);
grant all on fixture_category_codes to authenticated;
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001','Home');
insert into fixture_category_codes select 'editor', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
insert into fixture_category_codes select 'viewer', public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-000000000001','Groceries');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-000000000001','Owner account');
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'enabled')::boolean,'a new household has owned categories with no enrolment step');
select pg_temp.expect(not public.qadr_can_roundtrip_portable_backup(),'household membership blocks portable roundtrip even before first category');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_category_codes where role = 'editor'));
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'active editor gets write capability');
select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','Groceries');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') where name = 'Groceries' and user_id is null) = 1,'editor can create an independent same-name row with no creator ownership');
select pg_temp.fails($$select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001',' groceries ')$$,'23505','case/trim duplicate fails within household scope');
with prior as materialized (select id, created from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')),
updated as (select c.* from prior cross join lateral public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','Home food',prior.id) c)
select pg_temp.expect((select updated.id = prior.id and updated.created = prior.created and updated.name = 'Home food' from updated,prior),'rename keeps household category ID and creation time');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_category_codes where role = 'viewer'));
select pg_temp.expect(not (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_write')::boolean,'viewer is read-only');
select pg_temp.fails($$select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001','Viewer')$$,'42501','viewer cannot use definer writer');
select pg_temp.as_user('0d');
select pg_temp.expect(public.qadr_can_roundtrip_portable_backup(),'unrelated personal roundtrip still allowed');
select pg_temp.fails($$select public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')$$,'42501','outsider has no household capability');
select pg_temp.as_user('0a');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, category_id)
 select 'expense',100,'20000000-0000-0000-0000-000000000001',id
 from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')$$,'23514','direct restore cannot add owned link to legacy transaction');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, splits)
 select 'expense',100,'20000000-0000-0000-0000-000000000001',jsonb_build_array(jsonb_build_object('category_id',id,'amount',100))
 from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')$$,'23514','legacy splits cannot add owned links');
select pg_temp.fails($$delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'$$,'23514','household removal needs compatible category retirement');
insert into public.qadr_transactions (id, type, amount, account_id, date, category_id)
 values ('30000000-0000-0000-0000-000000000001','expense',100,'20000000-0000-0000-0000-000000000001',current_date,'40000000-0000-0000-0000-000000000001');
-- Synthetic-only historical data establishes legacy reassign regression.
reset role;
set session_replication_role = replica;
insert into public.qadr_transactions (id, user_id, type, amount, account_id, date, category_id)
 select '30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','expense',100,'20000000-0000-0000-0000-000000000001',current_date,id from public.qadr_categories where household_owned;
set session_replication_role = origin;
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000001","category_id":null},{"id":"30000000-0000-0000-0000-000000000002","category_id":null}]')$$,'23514','legacy mixed reassign rejects atomically');
select pg_temp.expect((select category_id is not null from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'),'earlier personal reassign was rolled back');
update public.qadr_transactions set category_id = null where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect((select category_id is null from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'),'standalone legacy personal reassignment still works');
update public.qadr_transactions set notes = 'keep owned reference' where id = '30000000-0000-0000-0000-000000000002';
select pg_temp.expect((select category_id is not null and notes = 'keep owned reference' from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002'),'untouched owned reference does not block unrelated edit');
select pg_temp.as_user('0b');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001', null);
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')) = 1,'owned row survives creator departure and logout deletion');
select pg_temp.expect(not public.qadr_can_roundtrip_portable_backup(),'existing owned data blocks unfaithful portable export');
reset role;
