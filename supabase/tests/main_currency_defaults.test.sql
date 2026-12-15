-- New accounts and households start in their owner's main currency.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');

set role authenticated;
-- A has no settings row yet; B picked US dollars.
select pg_temp.as_user('0b');
insert into public.qadr_user_settings (user_id, reporting_currency)
values ('00000000-0000-0000-0000-00000000000b', 'USD');

select pg_temp.as_user('0a');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A bank');
select pg_temp.expect((select currency from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000a1') = 'AED',
  'an account with no settings row starts in AED');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-00000000000a', 'A home');
select pg_temp.expect((select currency from public.qadr_households where id = '10000000-0000-0000-0000-00000000000a') = 'AED',
  'a household with no settings row starts in AED');

select pg_temp.as_user('0b');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B bank');
select pg_temp.expect((select currency from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000b1') = 'USD',
  'a new account starts in the main currency');
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000b2', 'B euro', 'EUR');
select pg_temp.expect((select currency from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000b2') = 'EUR',
  'a currency given on insert is kept');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-00000000000b', 'B home');
select pg_temp.expect((select currency from public.qadr_households where id = '10000000-0000-0000-0000-00000000000b') = 'USD',
  'a new household starts in its creator''s main currency');
reset role;

-- An AED purchase on a USD account keeps its original currency.
select pg_temp.expect((public.qadr_insert_transaction('00000000-0000-0000-0000-00000000000b', jsonb_build_object(
  'type', 'expense', 'amount', 2723, 'account_id', '20000000-0000-0000-0000-0000000000b1',
  'original_amount', 10000, 'original_currency', 'AED', 'fx_rate', 0.2723,
  'fx_status', 'exact', 'fx_source', 'bank_sms'))).original_currency = 'AED',
  'an AED amount on a USD account keeps AED as its original currency');
select pg_temp.expect((public.qadr_insert_transaction('00000000-0000-0000-0000-00000000000b', jsonb_build_object(
  'type', 'expense', 'amount', 500, 'account_id', '20000000-0000-0000-0000-0000000000b1',
  'original_amount', 500, 'original_currency', 'USD'))).original_currency is null,
  'a same-currency amount stores no original currency');
select pg_temp.expect((public.qadr_insert_transaction('00000000-0000-0000-0000-00000000000a', jsonb_build_object(
  'type', 'expense', 'amount', 500, 'account_id', '20000000-0000-0000-0000-0000000000a1',
  'original_amount', 500, 'original_currency', 'AED'))).original_currency is null,
  'an AED amount on an AED account stores no original currency, as before');

select 'PASSED';
