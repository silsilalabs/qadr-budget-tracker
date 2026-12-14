-- Personal category names are unique per person from now on; old duplicates stay.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.conflict(q text, what text) returns void language plpgsql as
  $$ begin begin execute q;
     exception when unique_violation then
       if sqlerrm not like 'You already have a category called%' then raise; end if;
       raise notice 'ok: %', what; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.expect(not has_schema_privilege('authenticated', 'qadr_category_integrity', 'USAGE'), 'claims are private');

set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_categories where lower(btrim(name)) = 'food') = 2,
  'existing duplicates are kept');
update public.qadr_categories set color = '#336699' where id = '40000000-0000-0000-0000-000000000002';
update public.qadr_categories set name = 'FOOD' where id = '40000000-0000-0000-0000-000000000002';
select pg_temp.expect(true, 'a duplicate can still be edited, and renamed to the same name in another case');
select pg_temp.conflict($$insert into public.qadr_categories (name) values ('  Food ')$$, 'a new category can''t take a name already in use');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-000000000003', 'Rent');
select pg_temp.conflict($$update public.qadr_categories set name = 'rent' where id = '40000000-0000-0000-0000-000000000001'$$,
  'and nor can a rename');
update public.qadr_categories set name = 'RENT' where id = '40000000-0000-0000-0000-000000000003';
select pg_temp.expect(true, 'renaming a category to its own name in another case is fine');
select pg_temp.conflict($$insert into public.qadr_categories (name) values (U&'Caf\00E9'), (U&'CAFE\0301')$$,
  'names match after Unicode normalisation, even within one insert');

delete from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001';
select pg_temp.conflict($$insert into public.qadr_categories (name) values ('Food')$$, 'one remaining copy still holds the name');
delete from public.qadr_categories where id = '40000000-0000-0000-0000-000000000002';
insert into public.qadr_categories (name) values ('Food');
select pg_temp.expect(true, 'once every copy is gone the name is free again');

select pg_temp.as_user('0b');
insert into public.qadr_categories (name) values ('Food'), ('Rent');
select pg_temp.expect((select count(*) from public.qadr_categories) = 2, 'another person can use the same names');

-- A household-owned category doesn't clash with anyone's personal ones.
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
select public.qadr_save_owned_category('10000000-0000-0000-0000-000000000001', 'Food');
select pg_temp.expect((select count(*) from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001') where name = 'Food') = 1,
  'a household can have a category with the same name as a member''s own');

reset role;
select pg_temp.expect((select sum(uses) from qadr_category_integrity.claims) =
                      (select count(*) from public.qadr_categories where not household_owned),
  'the claims match the personal categories');

do $$ begin raise notice 'ALL CATEGORY NAME CHECKS PASSED'; end $$;
