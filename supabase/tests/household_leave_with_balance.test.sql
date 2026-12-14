-- Leaving or removing someone with money still owed.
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
create table codes (code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes limit 1));
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes offset 1 limit 1));

-- A pays AED 9.00, split three ways: B and C each owe A 3.00.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 900, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Dinner', '10000000-0000-0000-0000-000000000001');

-- B can't slip out by deleting their own membership row.
select pg_temp.as_user('0b');
delete from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect(public.qadr_is_household_member('10000000-0000-0000-0000-000000000001'),
  'deleting your own active row does nothing');

-- Leaving with an open balance needs a decision.
select pg_temp.fails($$select public.qadr_household_leave('10000000-0000-0000-0000-000000000001')$$,
  'leaving with money owed is refused');
select pg_temp.expect(public.qadr_is_household_member('10000000-0000-0000-0000-000000000001'), 'B is still a member');

-- Settle up first, then leaving just works.
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300, to_user => '00000000-0000-0000-0000-00000000000a');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001');
select pg_temp.expect(not public.qadr_is_household_member('10000000-0000-0000-0000-000000000001'), 'B left after settling');
reset role;
select pg_temp.expect((select reason = 'left' and total = 0 and member_email = 'b@example.test'
                         from public.qadr_household_departures where user_id = '00000000-0000-0000-0000-00000000000b'),
  'the departure is recorded with nothing open');
set role authenticated;

-- An owner removing C, who still owes 3.00, has to choose to keep it on record.
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_household_remove_member(
  (select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000c'))$$,
  'removing someone with money owed is refused');
select public.qadr_household_remove_member(
  (select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000c'), keep_balance => true);
select pg_temp.expect((select reason = 'removed' and total = -300 and by_currency = '{"AED": -300}'
                         from public.qadr_household_departures where user_id = '00000000-0000-0000-0000-00000000000c'),
  'the final position is frozen on the departure');
select pg_temp.expect((select count(*) = 2 from public.qadr_household_departures), 'members see who left');

-- The former member can still be settled with, but only while something is open.
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  from_user => '00000000-0000-0000-0000-00000000000c', to_user => '00000000-0000-0000-0000-00000000000a', note => 'Paid in cash');
select pg_temp.expect(coalesce((select (p->>'total')::int
                         from jsonb_array_elements(public.qadr_household_balances('10000000-0000-0000-0000-000000000001')->'people') p
                        where p->>'user_id' = '00000000-0000-0000-0000-00000000000c'), 0) = 0,
  'a settle-up with a former member clears their balance');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 100,
  from_user => '00000000-0000-0000-0000-00000000000c', to_user => '00000000-0000-0000-0000-00000000000a', note => 'Paid in cash')$$,
  'nothing more can be settled with someone who left and owes nothing');

-- C sees their own departure record, not the household's other ones.
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) = 1 from public.qadr_household_departures), 'a former member sees only their own departure');

-- The last member can always leave; nobody is left to settle with.
select pg_temp.as_user('0a');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.expect(not exists (select 1 from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'),
  'the last member leaving deletes the household');
select pg_temp.expect(not exists (select 1 from public.qadr_household_departures), 'and its departure records go with it');

-- Internal helpers stay server-only.
set role authenticated;
select pg_temp.fails($$select public.qadr_household_open_balance(gen_random_uuid(), gen_random_uuid())$$, 'open balance check is server-only');
reset role;
\echo ALL LEAVE WITH BALANCE CHECKS PASSED
