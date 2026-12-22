-- Offline sync tombstones: deleting a synced row leaves a tombstone that the
-- owner and the row's household members can read, and nobody else; nobody can
-- write tombstones directly.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
create table codes (who text, code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select 'b', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where who = 'b'));

select pg_temp.as_user('0a');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'Private card');
insert into public.qadr_accounts (id, name, household_id)
  values ('20000000-0000-0000-0000-0000000000a2', 'Joint card', '10000000-0000-0000-0000-000000000001');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee) values
  ('30000000-0000-0000-0000-000000000001', 'expense', 500, '20000000-0000-0000-0000-0000000000a1', '2026-06-01', 'Lunch'),
  ('30000000-0000-0000-0000-000000000002', 'expense', 700, '20000000-0000-0000-0000-0000000000a2', '2026-06-02', 'Groceries');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-000000000001', 'Snacks');

select pg_temp.fails($q$ insert into public.qadr_sync_tombstones (table_name, row_id) values ('qadr_transactions', gen_random_uuid()) $q$,
  'nobody can write a tombstone directly');

delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001';
delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002';
delete from public.qadr_categories where id = '40000000-0000-0000-0000-000000000001';

select pg_temp.expect((select count(*) from public.qadr_sync_tombstones) = 3, 'the owner sees a tombstone for each deleted row');
select pg_temp.expect((select household_ids from public.qadr_sync_tombstones where row_id = '30000000-0000-0000-0000-000000000002')
                        = array['10000000-0000-0000-0000-000000000001'::uuid],
  'a transaction on a household account records that household');

select pg_temp.as_user('0b');
select pg_temp.expect((select array_agg(row_id::text) from public.qadr_sync_tombstones)
                        = array['30000000-0000-0000-0000-000000000002'],
  'a household member sees only the shared row''s tombstone');
select pg_temp.fails($q$ delete from public.qadr_sync_tombstones $q$, 'members can''t delete tombstones');

select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_sync_tombstones) = 0, 'an outsider sees no tombstones');

reset role;
select pg_temp.expect(
  (select count(*) from pg_indexes where indexname = 'qadr_transactions_updated_idx') = 1,
  'transactions have an index on updated');
select 'PASSED';
