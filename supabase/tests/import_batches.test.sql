-- Import history batches: owner-only RLS, value checks and table privileges.
\set ON_ERROR_STOP 1
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- Privileges.
select pg_temp.expect(not has_table_privilege('anon', 'public.qadr_import_batches', p), 'anon has no ' || p)
  from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES']) p;
select pg_temp.expect(not has_table_privilege('authenticated', 'public.qadr_import_batches', p), 'authenticated has no ' || p)
  from unnest(array['TRUNCATE', 'TRIGGER', 'REFERENCES']) p;
select pg_temp.expect(has_table_privilege('authenticated', 'public.qadr_import_batches', 'SELECT, INSERT, UPDATE, DELETE'),
  'authenticated can read and write its batches');
select pg_temp.expect((select relrowsecurity from pg_class where oid = 'public.qadr_import_batches'::regclass),
  'row level security is on');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

-- User A records a batch.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
insert into public.qadr_import_batches (id, source, included, excluded, duplicates, fingerprints)
  values ('10000000-0000-0000-0000-000000000001', 'csv', 2, 1, 1, '{"t1": "abc", "t2": "def"}');
select pg_temp.expect((select user_id from public.qadr_import_batches) = '00000000-0000-0000-0000-00000000000a',
  'user_id defaults to the signed-in user');
select pg_temp.fails($$insert into public.qadr_import_batches (source) values ('xls')$$, 'rejects an unknown source');
select pg_temp.fails($$insert into public.qadr_import_batches (source, fingerprints) values ('csv', '[]')$$,
  'rejects fingerprints that are not an object');
select pg_temp.fails($$insert into public.qadr_import_batches (source, included) values ('csv', -1)$$, 'rejects negative counts');
select pg_temp.fails($$insert into public.qadr_import_batches (source, user_id) values ('csv', '00000000-0000-0000-0000-00000000000b')$$,
  'cannot record a batch for another user');
update public.qadr_import_batches set excluded = 2;
select pg_temp.expect((select excluded from public.qadr_import_batches) = 2, 'owner can update its batch');
reset role;

-- User B sees and changes nothing of A's.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
set role authenticated;
select pg_temp.expect((select count(*) from public.qadr_import_batches) = 0, 'another user cannot see the batch');
update public.qadr_import_batches set fingerprints = '{}' where id = '10000000-0000-0000-0000-000000000001';
delete from public.qadr_import_batches where id = '10000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.expect((select fingerprints from public.qadr_import_batches) = '{"t1": "abc", "t2": "def"}'::jsonb,
  'another user cannot change or delete the batch');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
set role authenticated;
select pg_temp.fails($$update public.qadr_import_batches set user_id = '00000000-0000-0000-0000-00000000000b'$$,
  'owner cannot hand the batch to another user');
reset role;

-- Anonymous callers are refused outright.
set role anon;
select pg_temp.fails($$select * from public.qadr_import_batches$$, 'anon cannot read batches');
select pg_temp.fails($$insert into public.qadr_import_batches (source) values ('csv')$$, 'anon cannot insert batches');
reset role;

-- Deleting the user removes their batches.
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect((select count(*) from public.qadr_import_batches) = 0, 'batches go with the user');
\echo ALL IMPORT BATCH CHECKS PASSED
