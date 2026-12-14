-- Settle-up checks and who can write to shared accounts.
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
create table ids (k text, id uuid);
grant all on ids to authenticated;

set role authenticated;
-- A owns Home (split); B and C are editors.
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a2', 'Joint');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a3', 'A wallet');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes limit 1));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B card');
insert into public.qadr_accounts (id, name, currency) values ('20000000-0000-0000-0000-0000000000b2', 'B dollars', 'USD');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes offset 1 limit 1));

-- A shares their card with Home and gives Joint to the household.
select pg_temp.as_user('0a');
update public.qadr_accounts set household_id = '10000000-0000-0000-0000-000000000001' where id in ('20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a2');
select public.qadr_account_give_to_household('20000000-0000-0000-0000-0000000000a2');
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 900, '20000000-0000-0000-0000-0000000000a3', '2026-12-02', 'Dinner', '10000000-0000-0000-0000-000000000001');

-- B sees A's shared card but can't write to it; the household's own account is fine.
select pg_temp.as_user('0b');
select pg_temp.expect(public.qadr_can_view_account('20000000-0000-0000-0000-0000000000a1'), 'B can see A''s shared card');
select pg_temp.expect(not public.qadr_can_edit_account('20000000-0000-0000-0000-0000000000a1'), 'B can''t edit A''s shared card');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, payee)
  values ('expense', 100, '20000000-0000-0000-0000-0000000000a1', '2026-12-03', 'Coffee')$$, 'B can''t add to A''s shared card');
select pg_temp.expect(public.qadr_can_edit_account('20000000-0000-0000-0000-0000000000a2'), 'B can edit the household''s own account');
insert into public.qadr_transactions (type, amount, account_id, date, payee)
  values ('expense', 100, '20000000-0000-0000-0000-0000000000a2', '2026-12-03', 'Milk');
select pg_temp.expect(true, 'B adds to the household''s own account');

-- Settle-up transfers: only between your own and the household's own accounts.
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  to_user => '00000000-0000-0000-0000-00000000000a',
  from_account_id => '20000000-0000-0000-0000-0000000000b1', to_account_id => '20000000-0000-0000-0000-0000000000a1')$$,
  'B can''t move money into A''s personal card');
insert into ids select 'b-paid', (public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  to_user => '00000000-0000-0000-0000-00000000000a',
  from_account_id => '20000000-0000-0000-0000-0000000000b1', to_account_id => '20000000-0000-0000-0000-0000000000a2')->>'id')::uuid;
select pg_temp.expect(true, 'B settles from B''s card into the household account');

-- Recording that someone else paid.
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  from_user => '00000000-0000-0000-0000-00000000000c', to_user => '00000000-0000-0000-0000-00000000000a', note => 'cash')$$,
  'an editor can''t record a payment for someone else');
select pg_temp.as_user('0a');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  from_user => '00000000-0000-0000-0000-00000000000c', to_user => '00000000-0000-0000-0000-00000000000b')$$,
  'an owner needs a note to record for someone else');
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  from_user => '00000000-0000-0000-0000-00000000000c', to_user => '00000000-0000-0000-0000-00000000000a', note => 'Paid me in cash');
select pg_temp.expect(true, 'an owner records a cash payment from C with a note');

-- For-account and currency checks.
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 100,
  to_user => '00000000-0000-0000-0000-00000000000a', for_account_id => '20000000-0000-0000-0000-0000000000b2')$$,
  'for-account must belong to the household');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 100,
  to_user => '00000000-0000-0000-0000-00000000000a', currency => 'EUR')$$,
  'a currency the household doesn''t use is refused');
select pg_temp.fails($$select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 100,
  to_user => '00000000-0000-0000-0000-00000000000a', currency => 'dollars')$$,
  'a made-up currency is refused');
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 100,
  to_user => '00000000-0000-0000-0000-00000000000a', for_account_id => '20000000-0000-0000-0000-0000000000a1', currency => 'aed');
select pg_temp.expect((select currency = 'AED' from public.qadr_household_settlements order by created desc limit 1),
  'a lower-case currency is stored as AED');

-- Undoing keeps the transfer unless asked.
select public.qadr_household_delete_settlement((select id from ids where k = 'b-paid'));
select pg_temp.expect(exists (select 1 from public.qadr_transactions where type = 'transfer' and payee = 'Settle up: Home'),
  'undoing a settle-up keeps its transfer');
insert into ids select 'b-paid-2', (public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 200,
  to_user => '00000000-0000-0000-0000-00000000000a',
  from_account_id => '20000000-0000-0000-0000-0000000000b1', to_account_id => '20000000-0000-0000-0000-0000000000a2')->>'id')::uuid;
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_household_delete_settlement((select id from ids where k = 'b-paid-2'))$$,
  'only the person who recorded it can undo it');
select pg_temp.as_user('0b');
select public.qadr_household_delete_settlement((select id from ids where k = 'b-paid-2'), remove_transfer => true);
select pg_temp.expect((select count(*) = 1 from public.qadr_transactions where type = 'transfer' and payee = 'Settle up: Home'),
  'asking removes the transfer too');
-- A plain delete (older apps) keeps the transfer as well.
insert into ids select 'b-paid-3', (public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 50,
  to_user => '00000000-0000-0000-0000-00000000000a',
  from_account_id => '20000000-0000-0000-0000-0000000000b1', to_account_id => '20000000-0000-0000-0000-0000000000a2')->>'id')::uuid;
delete from public.qadr_household_settlements where id = (select id from ids where k = 'b-paid-3');
select pg_temp.expect((select count(*) = 2 from public.qadr_transactions where type = 'transfer' and payee = 'Settle up: Home'),
  'a direct delete keeps the transfer');

-- A still writes to their own shared card.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (type, amount, account_id, date, payee)
  values ('expense', 100, '20000000-0000-0000-0000-0000000000a1', '2026-12-05', 'Fuel');
select pg_temp.expect(true, 'the owner of a shared card still writes to it');
reset role;
\echo ALL SETTLE-UP RULE CHECKS PASSED
