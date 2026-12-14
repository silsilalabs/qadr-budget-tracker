-- qadr_household_balances: one server answer for who owes whom, per currency and
-- converted to the household currency.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
create or replace function pg_temp.person(b jsonb, u text) returns jsonb language sql as
  $$ select x from jsonb_array_elements(b->'people') x where x->>'user_id' = '00000000-0000-0000-0000-0000000000' || u $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
insert into public.qadr_fx_rates (base, quote, rate_date, rate, provider) values ('USD', 'AED', '2026-12-01', 3.7, 'test');
create table codes (code text);
grant all on codes to authenticated;
create table b (v jsonb);
grant all on b to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000a2', 'A euros', 'EUR');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes));
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000b1', 'B dollars', 'USD');

-- A shares AED 3.00, B shares USD 10.00; both split 50/50.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 300, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Bakery', '10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('0b');
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 1000, '20000000-0000-0000-0000-0000000000b1', '2026-12-03', 'Taxi', '10000000-0000-0000-0000-000000000001');

select pg_temp.as_user('0a');
insert into b select public.qadr_household_balances('10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select pg_temp.person(v, '0a')->'by_currency' from b) = '{"AED": 150, "USD": -500}', 'per-currency detail is kept');
select pg_temp.expect((select (pg_temp.person(v, '0a')->>'total')::int from b) = -1700, 'totals use the stored rate (150 - 500 x 3.7)');
select pg_temp.expect((select (pg_temp.person(v, '0b')->>'total')::int from b) = 1700, 'the other side matches');
select pg_temp.expect((select v->'debts' from b) = '[{"to": "00000000-0000-0000-0000-00000000000b", "from": "00000000-0000-0000-0000-00000000000a", "amount": 1700, "currency": "AED"}]',
  'one payment in the household currency clears it');

-- A currency with no rate is reported, not guessed.
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 200, '20000000-0000-0000-0000-0000000000a2', '2026-12-04', 'Museum', '10000000-0000-0000-0000-000000000001');
truncate b;
insert into b select public.qadr_household_balances('10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select pg_temp.person(v, '0a')->'missing' from b) = '["EUR"]', 'a currency without a rate is listed as missing');
select pg_temp.expect((select (pg_temp.person(v, '0a')->>'total')::int from b) = -1700, 'and left out of the total');

-- A settle-up counts.
select pg_temp.as_user('0a');
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 1000, to_user => '00000000-0000-0000-0000-00000000000b', currency => 'AED');
truncate b;
insert into b select public.qadr_household_balances('10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select (pg_temp.person(v, '0a')->>'total')::int from b) = -700, 'a settle-up reduces what A owes');

-- B leaves and still shows, as a former member.
select pg_temp.as_user('0b');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001', keep_balance => true);
select pg_temp.as_user('0a');
truncate b;
insert into b select public.qadr_household_balances('10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select (pg_temp.person(v, '0b')->>'active')::boolean = false and (pg_temp.person(v, '0b')->>'total')::int = 700 from b),
  'a former member keeps their balance');

-- Reimburse mode: the household owes each payer what they paid, less pay-backs.
update public.qadr_households set settle_mode = 'reimburse' where id = '10000000-0000-0000-0000-000000000001';
truncate b;
insert into b select public.qadr_household_balances('10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select pg_temp.person(v, '0a')->'by_currency' from b) = '{"AED": 300, "EUR": 200}', 'reimburse: A is owed what A paid');
select pg_temp.expect((select (pg_temp.person(v, '0b')->>'total')::int from b) = 3700, 'reimburse: B is owed USD 10.00 = AED 37.00');
select pg_temp.expect((select v->'debts' from b) = '[]', 'reimburse mode has no member-to-member payments');

-- Outsiders get nothing.
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_household_balances('10000000-0000-0000-0000-000000000001')$$, 'an outsider can''t read balances');
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_household_balances_internal('10000000-0000-0000-0000-000000000001')$$, 'the unchecked version is server-only');
reset role;
\echo ALL HOUSEHOLD BALANCE CHECKS PASSED
