-- Household-owned accounts, personal <-> joint transfers, visibility and hand-over.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
create or replace function pg_temp.rows(q text) returns bigint language plpgsql as
  $$ declare n bigint; begin execute q; get diagnostics n = row_count; return n; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;

set role authenticated;
-- A creates Home and invites B (editor) and C (viewer).
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select 'editor', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'viewer', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A salary');
insert into public.qadr_accounts (id, name, household_id, household_owned)
  values ('20000000-0000-0000-0000-00000000000f', 'Joint', '10000000-0000-0000-0000-000000000001', true);
select pg_temp.expect(true, 'owner creates a household-owned account');
select pg_temp.as_user('0b');
select pg_temp.expect(not exists(select 1 from public.qadr_accounts where household_owned), 'nonmember cannot read Joint');
select pg_temp.fails($$insert into public.qadr_accounts (name, household_id, household_owned) values ('Outside', '10000000-0000-0000-0000-000000000001', true)$$, 'nonmember cannot create a household account');
select public.qadr_household_join((select code from codes where role = 'editor'));
insert into public.qadr_accounts (name, household_id, household_owned) values ('Editor joint', '10000000-0000-0000-0000-000000000001', true);
select pg_temp.as_user('0a');
select pg_temp.expect(exists(select 1 from public.qadr_accounts where name = 'Editor joint' and household_owned and user_id <> auth.uid()), 'owner sees joint account created by editor');
delete from public.qadr_accounts where name = 'Editor joint';
select pg_temp.as_user('0b');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B card');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'viewer'));

-- Visibility of accounts.
select pg_temp.as_user('0b');
select pg_temp.expect((select array_agg(name order by name) from public.qadr_accounts) = array['B card', 'Joint'], 'B sees own card and Joint, not A salary');
select pg_temp.as_user('0c');
select pg_temp.expect((select array_agg(name) from public.qadr_accounts) = array['Joint'], 'viewer sees only Joint');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date) values ('expense', 100, '20000000-0000-0000-0000-00000000000f', current_date)$$, 'viewer cannot add to Joint');
select pg_temp.fails($$insert into public.qadr_accounts (name, household_id, household_owned) values ('X', '10000000-0000-0000-0000-000000000001', true)$$, 'viewer cannot create a household account');

-- Transfers both ways.
select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, date, payee)
  values ('30000000-0000-0000-0000-000000000001', 'transfer', 5000, '20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000f', '2026-12-01', '');
select pg_temp.expect(true, 'A moves money from a private account into Joint');
select pg_temp.as_user('0b');
insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, date, payee)
  values ('30000000-0000-0000-0000-000000000002', 'transfer', 1000, '20000000-0000-0000-0000-00000000000f', '20000000-0000-0000-0000-0000000000b1', '2026-12-02', 'Card payment');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee)
  values ('30000000-0000-0000-0000-000000000003', 'expense', 300, '20000000-0000-0000-0000-00000000000f', '2026-12-03', 'Groceries');
select pg_temp.expect(true, 'B pays their card from Joint and spends from Joint');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, to_account_id, date) values ('transfer', 1, '20000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000a1', current_date)$$, 'B cannot transfer into A''s private account');
select pg_temp.expect((select count(*) from public.qadr_transactions) = 3, 'B sees all three Joint transactions, including A''s deposit');
select pg_temp.expect(pg_temp.rows($$update public.qadr_transactions set payee = 'x' where id = '30000000-0000-0000-0000-000000000001'$$) = 0, 'B cannot edit A''s deposit');
select pg_temp.expect(pg_temp.rows($$delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001'$$) = 0, 'B cannot delete A''s deposit');
-- The bulk-edit RPC follows the same rule as the tx_update policy.
select pg_temp.expect((public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000003","payee":"Groceries (weekly)"}]'))->0->>'payee' = 'Groceries (weekly)', 'B edits their own Joint expense through the RPC');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000003","account_id":"20000000-0000-0000-0000-0000000000a1"}]')$$, 'B cannot move their Joint expense onto A''s private account through the RPC');
select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, date, payee)
  values ('30000000-0000-0000-0000-000000000005', 'transfer', 700, '20000000-0000-0000-0000-00000000000f', '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Card payment');
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000005","payee":"x","amount":1}]')$$, 'editor B cannot edit A''s Joint -> private transfer through the RPC');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000005","type":"expense","to_account_id":null}]')$$, 'editor B cannot turn A''s Joint -> private transfer into a Joint expense through the RPC');
select pg_temp.expect((select type || ':' || amount || ':' || to_account_id || ':' || payee from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005')
  = 'transfer:700:20000000-0000-0000-0000-0000000000a1:Card payment', 'A''s transfer is unchanged');
select pg_temp.as_user('0a');
select pg_temp.expect(pg_temp.rows($$delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000005'$$) = 1, 'A removes their own transfer');
select pg_temp.as_user('0b');
select pg_temp.as_user('0a');
select pg_temp.expect(pg_temp.rows($$delete from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002'$$) = 0, 'A cannot delete B''s card payment (touches B''s card)');
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_transactions) = 3, 'viewer sees Joint activity');
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000b1'), 'viewer still cannot see B''s card');

-- Only the sharer can unshare; ownership flags only through RPCs.
select pg_temp.as_user('0b');
select public.qadr_share_account('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('0a');
select pg_temp.fails($$update public.qadr_accounts set household_id = null where id = '20000000-0000-0000-0000-0000000000b1'$$, 'owner cannot unshare B''s account');
select pg_temp.fails($$update public.qadr_accounts set household_owned = false where id = '20000000-0000-0000-0000-00000000000f'$$, 'household_owned cannot be flipped directly');
select pg_temp.as_user('0b');
select pg_temp.expect((public.qadr_account_give_to_household('20000000-0000-0000-0000-0000000000b1'))->>'household_owned' = 'true', 'B gives the card to the household');
select pg_temp.fails($$select public.qadr_share_account('20000000-0000-0000-0000-0000000000b1', null)$$, 'B can no longer unshare it');
select pg_temp.as_user('0a');
select pg_temp.expect((public.qadr_account_return_to_member('20000000-0000-0000-0000-0000000000b1',
  (select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b')))->>'household_owned' = 'false', 'owner returns the card to B');
select pg_temp.as_user('0b');
select public.qadr_share_account('20000000-0000-0000-0000-0000000000b1', null);
select pg_temp.as_user('0a');
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000b1'), 'B unshared the card; A no longer sees it');

-- A records a categorized joint expense with one of their own categories.
select pg_temp.as_user('0a');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-0000000000a1', 'Food');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, category_id)
  values ('30000000-0000-0000-0000-000000000004', 'expense', 80, '20000000-0000-0000-0000-00000000000f', '2026-12-04', 'Bakery', '40000000-0000-0000-0000-0000000000a1');
select pg_temp.expect(true, 'A adds a categorized expense on Joint');

-- A leaves (naming B): Joint stays, A keeps only their own side.
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001',
  (select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b'));
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000f'), 'A lost Joint, which they created');
select pg_temp.expect((select array_agg(id::text) from public.qadr_transactions) = array['30000000-0000-0000-0000-000000000001'], 'A still sees their own deposit from their salary account, nothing else');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000004","payee":"changed after leaving"}]')$$, 'former member A cannot edit their old Joint expense through the RPC');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000004","account_id":"20000000-0000-0000-0000-0000000000a1"}]')$$, 'former member A cannot move their old Joint expense to their own account through the RPC');
select pg_temp.as_user('0b');
select pg_temp.expect(exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000f'), 'Joint stays with the household');
select pg_temp.expect((select account_id::text || ':' || payee from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000004') = '20000000-0000-0000-0000-00000000000f:Bakery', 'A''s old Joint expense is unchanged');
select pg_temp.expect(pg_temp.rows($$update public.qadr_transactions set payee = 'Bakery (bread)' where id = '30000000-0000-0000-0000-000000000004'$$) = 1, 'B edits the expense A entered on Joint after A left');

-- A deletes their login: Joint survives (created by A), the deposit stays as income on Joint.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect((select user_id from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000f') = '00000000-0000-0000-0000-00000000000b', 'Joint handed to B when its creator''s login is deleted');
select pg_temp.expect((select type || ':' || amount from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000001') = 'income:5000', 'A''s deposit kept as income on Joint');
select pg_temp.expect((select count(*) from public.qadr_transactions) = 4, 'no Joint history lost');
select pg_temp.expect((select category_id::text from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000004') = '40000000-0000-0000-0000-0000000000a1', 'categorized joint expense keeps its category');
select pg_temp.expect((select user_id::text || ':' || household_id::text from public.qadr_categories where id = '40000000-0000-0000-0000-0000000000a1')
  = '00000000-0000-0000-0000-00000000000b:10000000-0000-0000-0000-000000000001', 'A''s category went to B and the household');

-- B deletes Joint: the card payment out of it survives on B's card as income.
set role authenticated;
select pg_temp.as_user('0b');
select pg_temp.expect(pg_temp.rows($$delete from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000f'$$) = 1, 'owner deletes Joint');
select pg_temp.expect((select type || ':' || account_id from public.qadr_transactions where id = '30000000-0000-0000-0000-000000000002') = 'income:20000000-0000-0000-0000-0000000000b1', 'card payment kept as income on B''s card');
select pg_temp.expect((select count(*) from public.qadr_transactions) = 1, 'Joint''s own entries went with it');
reset role;
\echo ALL HOUSEHOLD ACCOUNT CHECKS PASSED
