-- Counting an existing transfer as a household settle-up.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
-- What Home owes a member, in minor units of the household currency.
create or replace function pg_temp.owed(u text) returns bigint language sql as
  $$ select coalesce((select (p->>'total')::bigint
       from jsonb_array_elements(public.qadr_household_balances('10000000-0000-0000-0000-000000000001')->'people') p
      where p->>'user_id' = '00000000-0000-0000-0000-0000000000' || u), 0) $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test');
create table codes (code text);
grant all on codes to authenticated;
create table ids (k text, id uuid);
grant all on ids to authenticated;

set role authenticated;
-- A owns Home ("household pays back"); B is an editor.
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a2', 'Joint');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a3', 'A bank');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a4', 'Joint card');
update public.qadr_accounts set household_id = '10000000-0000-0000-0000-000000000001'
 where id in ('20000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-0000000000a4');
select public.qadr_account_give_to_household('20000000-0000-0000-0000-0000000000a2');
select public.qadr_account_give_to_household('20000000-0000-0000-0000-0000000000a4');
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes limit 1));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B bank');

-- A paid AED 15.00 for the house on their own card.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (type, amount, account_id, date, payee, share_household_id)
  values ('expense', 1500, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Groceries', '10000000-0000-0000-0000-000000000001');
select pg_temp.expect(pg_temp.owed('0a') = 1500, 'Home owes A 15.00');

-- The monthly payment from the joint account into A's card, and other transfers.
with x as (insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, payee)
  values ('transfer', 1000, '20000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-0000000000a1', '2026-12-07', 'Card payment')
  returning id)
  insert into ids select 'pay', id from x;
with x as (insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, payee)
  values ('transfer', 500, '20000000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-0000000000a1', '2026-12-07', 'Own move')
  returning id)
  insert into ids select 'mine', id from x;
with x as (insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, payee)
  values ('transfer', 500, '20000000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-0000000000a4', '2026-12-07', 'Joint card bill')
  returning id)
  insert into ids select 'inside', id from x;
insert into ids select 'groceries', id from public.qadr_transactions where payee = 'Groceries';

-- Which transfers can count.
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'mine'))$$, 'a transfer between your own accounts doesn''t pay you back');
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'inside'))$$, 'a transfer between the household''s accounts doesn''t pay anyone back');
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'groceries'))$$, 'an expense isn''t a transfer');
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'), p_amount => 1001)$$, 'more than the transfer is refused');

-- B can't link A's transfer into A's personal card.
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'))$$, 'someone who can''t edit the transfer can''t link it');

-- Part of the payment counts.
select pg_temp.as_user('0a');
insert into ids select 'link1', (public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'), p_amount => 600)->>'id')::uuid;
select pg_temp.expect((select linked_transfer and amount = 600 and date = '2026-12-07' and from_user is null
    and to_user = '00000000-0000-0000-0000-00000000000a' and currency = 'AED'
  from public.qadr_household_settlements where id = (select id from ids where k = 'link1')),
  'the settle-up takes the transfer''s date and pays A back');
select pg_temp.expect(pg_temp.owed('0a') = 900, 'Home now owes A 9.00');
select pg_temp.expect((select (details->>'linked')::boolean from public.qadr_household_activity
  where kind = 'settled' and subject_id = (select id from ids where k = 'link1')), 'the activity row says it came from a transfer');
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'))$$, 'the same transfer counts once per household');

-- Unlinking keeps the transfer, even when asked to remove it.
select public.qadr_household_delete_settlement((select id from ids where k = 'link1'), remove_transfer => true);
select pg_temp.expect(exists (select 1 from public.qadr_transactions where id = (select id from ids where k = 'pay')),
  'unlinking keeps the transfer');
select pg_temp.expect(pg_temp.owed('0a') = 1500, 'the balance goes back up');

-- With no amount, the whole transfer counts.
insert into ids select 'link2', (public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'))->>'id')::uuid;
select pg_temp.expect(pg_temp.owed('0a') = 500, 'the full payment counts by default');

-- Editing the transfer keeps the settle-up true to it.
select pg_temp.fails($$update public.qadr_transactions set amount = 900 where id = (select id from ids where k = 'pay')$$,
  'the amount can''t drop below what''s counted');
update public.qadr_transactions set amount = 1200, date = '2026-12-08' where id = (select id from ids where k = 'pay');
select pg_temp.expect((select amount = 1000 and date = '2026-12-08' from public.qadr_household_settlements
  where id = (select id from ids where k = 'link2')), 'a bigger amount is fine and the new date carries over');
update public.qadr_transactions set to_account_id = '20000000-0000-0000-0000-0000000000a3'
 where id = (select id from ids where k = 'pay');
select pg_temp.expect(not exists (select 1 from public.qadr_household_settlements where id = (select id from ids where k = 'link2')),
  'moving the transfer to another account removes its settle-up');
select pg_temp.expect(pg_temp.owed('0a') = 1500, 'and the balance goes back up');
update public.qadr_transactions set to_account_id = '20000000-0000-0000-0000-0000000000a1'
 where id = (select id from ids where k = 'pay');
insert into ids select 'link3', (public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'pay'), p_amount => 1000)->>'id')::uuid;

-- Deleting the transfer takes the settle-up with it.
delete from public.qadr_transactions where id = (select id from ids where k = 'pay');
select pg_temp.expect(not exists (select 1 from public.qadr_household_settlements where id = (select id from ids where k = 'link3')),
  'deleting the transfer removes its settle-up');
select pg_temp.expect(pg_temp.owed('0a') = 1500, 'and the balance goes back up');

-- A settle-up made on the household screen still removes its own transfer when asked.
insert into ids select 'own', (public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 200,
  from_account_id => '20000000-0000-0000-0000-0000000000a2', to_account_id => '20000000-0000-0000-0000-0000000000a1')->>'id')::uuid;
select public.qadr_household_delete_settlement((select id from ids where k = 'own'), remove_transfer => true);
select pg_temp.expect(not exists (select 1 from public.qadr_transactions where payee = 'Settle up: Home'),
  'the household screen''s own transfer still goes when asked');

-- Split mode: B's transfer pays A.
update public.qadr_households set settle_mode = 'split' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.as_user('0b');
with x as (insert into public.qadr_transactions (type, amount, account_id, to_account_id, date, payee)
  values ('transfer', 700, '20000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000a2', '2026-12-08', 'To A')
  returning id)
  insert into ids select 'b-pay', id from x;
select pg_temp.fails($$select public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'b-pay'))$$, 'split mode needs who was paid');
insert into ids select 'b-link', (public.qadr_household_settle_from_transfer('10000000-0000-0000-0000-000000000001',
  (select id from ids where k = 'b-pay'), p_to_user => '00000000-0000-0000-0000-00000000000a')->>'id')::uuid;
select pg_temp.expect((select from_user = '00000000-0000-0000-0000-00000000000b' and to_user = '00000000-0000-0000-0000-00000000000a'
    and amount = 700 from public.qadr_household_settlements where id = (select id from ids where k = 'b-link')),
  'in split mode the transfer is B paying A');
reset role;
\echo ALL SETTLE-FROM-TRANSFER CHECKS PASSED
