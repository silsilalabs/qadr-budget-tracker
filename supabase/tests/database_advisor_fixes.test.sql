-- Checks for 20261220000100_database_advisor_fixes.sql. Every check raises on failure.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

-- Every foreign key in public has an index that starts with its columns.
select pg_temp.expect(not exists (
  select 1 from pg_constraint c
   where c.contype = 'f' and c.connamespace = 'public'::regnamespace
     and not exists (
       select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
          and c.conkey @> (i.indkey::int2[])[0:cardinality(c.conkey) - 1])),
  'every public foreign key has a covering index');

-- No policy on a qadr table calls auth.uid() per row.
select pg_temp.expect(not exists (
  select 1 from pg_policies p
   where p.schemaname = 'public' and p.tablename like 'qadr\_%'
     and regexp_replace(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''),
                        '\(\s*SELECT auth\.uid\(\) AS uid\)', '', 'gi') ~* 'auth\.uid\(\)'),
  'policies wrap auth.uid() in a select');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');

set role authenticated;

-- The creator can still create a household and read it back in the same statement.
select pg_temp.as_user('0a');
create temp table made as
  with h as (insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Example home') returning id)
  select id from h;
select pg_temp.expect((select count(*) from made) = 1, 'creator reads the new household back on insert');
select pg_temp.expect(public.qadr_is_household_owner('10000000-0000-0000-0000-000000000001'), 'creator is an owner member');

-- An outsider still can't read the household.
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_households) = 0, 'outsider sees no household');

-- Settings policies still scope rows to their owner.
select pg_temp.as_user('0a');
insert into public.qadr_user_settings (user_id) values ('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect((select count(*) from public.qadr_user_settings) = 1, 'owner reads their settings');
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_user_settings) = 0, 'another user reads no settings');
update public.qadr_user_settings set reporting_currency = 'USD';
select pg_temp.as_user('0a');
select pg_temp.expect((select reporting_currency from public.qadr_user_settings) is distinct from 'USD', 'another user cannot change settings');

reset role;
