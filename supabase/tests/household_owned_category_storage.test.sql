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
 ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
create table fixture_owned_category_invites (code text);
grant all on fixture_owned_category_invites to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001','Home');
insert into fixture_owned_category_invites
  select public.qadr_household_invite('10000000-0000-0000-0000-000000000001','viewer')->>'invite_code';
insert into public.qadr_categories (name) values ('Groceries');
insert into public.qadr_categories (name, household_id)
  values ('Shared personal', '10000000-0000-0000-0000-000000000001');
select pg_temp.fails($$insert into public.qadr_categories (name, user_id, household_id, household_owned)
 values ('Cannot create', null, '10000000-0000-0000-0000-000000000001', true)$$,'42501','owner has no old-client path to create owned categories');
reset role;
-- Synthetic rows only; do not seed an owned category in a real household.
insert into public.qadr_categories (id, name, user_id, household_id, household_owned)
 values ('40000000-0000-0000-0000-000000000001', 'Groceries', null, '10000000-0000-0000-0000-000000000001', true);
select pg_temp.fails($$insert into public.qadr_categories (name, user_id, household_id, household_owned)
 values (' groceries ', null, '10000000-0000-0000-0000-000000000001', true)$$,'23505','scope enforces case/trim household name uniqueness');
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_categories) = 2,'legacy owner sees personal and shared-personal only');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') where name = 'Groceries') = 1,'scoped RPC returns distinct same-name household row');
update public.qadr_categories set name = 'My groceries' where name = 'Groceries';
select pg_temp.expect((select count(*) from public.qadr_categories where name = 'My groceries') = 1,'legacy personal edit still works');
update public.qadr_categories set name = 'Legacy overwrite' where id = '40000000-0000-0000-0000-000000000001';
delete from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001';
select pg_temp.expect((select name from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')) = 'Groceries','legacy writes cannot touch the owned row');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_owned_category_invites));
select pg_temp.expect((select count(*) from public.qadr_categories) = 1,'viewer sees shared personal category in legacy API');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')) = 1,'viewer can use explicitly scoped read only');
select pg_temp.as_user('0c');
select pg_temp.fails($$ select * from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') $$,'42501','outsider cannot read owned categories');
select pg_temp.expect((select count(*) from public.qadr_categories) = 0,'outsider sees no household categories through legacy API');
reset role;
