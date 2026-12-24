-- API keys: who can make, list and turn them off, and that each qadr_api_* read stays with
-- the person it is asked for.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
create or replace function pg_temp.ids(j jsonb) returns text language sql as
  $$ select coalesce(string_agg(right(x->>'id', 2), ',' order by x->>'id'), '') from jsonb_array_elements(j) x $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test');
create table made (who text, j jsonb);
grant all on made to authenticated, service_role;

set role authenticated;

-- Making keys ------------------------------------------------------------------------
select pg_temp.as_user('0a');
insert into made select 'a', public.qadr_create_api_key('  Tracker ', array['days', 'days', 'accounts'], 30);
select pg_temp.expect((select j->>'key' ~ '^sfk_[0-9a-f]{48}$' and j->>'name' = 'Tracker'
    and j->'scopes' = '["accounts","days"]' from made where who = 'a'), 'a key is made with a clean name and scopes');
select pg_temp.expect((select k.key_preview = left(m.j->>'key', 8) || '…' || right(m.j->>'key', 4)
    and k.expires_at between now() + interval '29 days' and now() + interval '31 days'
    from public.qadr_api_keys k, made m where m.who = 'a'), 'the list shows a preview and the end date');
select pg_temp.fails('select key_hash from public.qadr_api_keys', 'the hash can''t be read');
select pg_temp.fails($$insert into public.qadr_api_keys (user_id, name, key_hash, key_preview, scopes)
  values (auth.uid(), 'x', 'x', 'x', '{days}')$$, 'keys can''t be inserted directly');
select pg_temp.fails($$update public.qadr_api_keys set scopes = '{transactions}'$$, 'a key can''t be widened');
select pg_temp.fails($$select public.qadr_create_api_key('', '{days}')$$, 'a key needs a name');
select pg_temp.fails($$select public.qadr_create_api_key('x', '{}')$$, 'a key needs a permission');
select pg_temp.fails($$select public.qadr_create_api_key('x', '{write}')$$, 'unknown permissions are refused');
select pg_temp.fails($$select public.qadr_create_api_key('x', '{days,null}')$$, 'null permissions are refused');
select pg_temp.fails($$select public.qadr_create_api_key('x', '{days}', 0)$$, 'an end date must be ahead');
do $$ begin for i in 2..10 loop perform public.qadr_create_api_key('k' || i, '{days}'); end loop; end $$;
select pg_temp.fails($$select public.qadr_create_api_key('k11', '{days}')$$, 'ten keys at most');

select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) = 0 from public.qadr_api_keys), 'nobody sees another person''s keys');
delete from public.qadr_api_keys;
insert into made select 'b', public.qadr_create_api_key('B', '{days}');
select pg_temp.fails($$select public.qadr_api_open('x')$$, 'signed-in people can''t call qadr_api_open');
select pg_temp.fails($$select public.qadr_api_households(auth.uid())$$, 'or qadr_api_households');
select pg_temp.fails($$select public.qadr_api_ledger(auth.uid(), null, null, null)$$, 'or qadr_api_ledger');
select pg_temp.fails($$select public.qadr_api_net_worth(auth.uid())$$, 'or qadr_api_net_worth');
select pg_temp.fails($$select public.qadr_api_transactions(auth.uid(), '2026-01-01', '2026-12-31', null, null, 5)$$, 'or qadr_api_transactions');
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) = 10 from public.qadr_api_keys), 'nobody can turn off another person''s keys');

-- Data: A and B share a home, C is a stranger -----------------------------------------
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
create temp table codes as select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code' as code;
insert into public.qadr_accounts (id, name, currency) values
  ('20000000-0000-0000-0000-0000000000a1', 'A bank', 'AED'), ('20000000-0000-0000-0000-0000000000a2', 'A dollars', 'USD');
insert into public.qadr_accounts (id, name, household_id) values
  ('20000000-0000-0000-0000-0000000000a3', 'A shared', '10000000-0000-0000-0000-000000000001');
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-0000000000a1', 'Food');
insert into public.qadr_transactions (id, type, amount, account_id, to_account_id, to_amount, date, payee, notes) values
  ('30000000-0000-0000-0000-0000000000a1', 'expense', 500, '20000000-0000-0000-0000-0000000000a1', null, null, '2026-06-01', 'Shop', 'private note'),
  ('30000000-0000-0000-0000-0000000000a2', 'transfer', 3673, '20000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a2', 1000, '2026-06-02', 'Move', ''),
  ('30000000-0000-0000-0000-0000000000a3', 'expense', 900, '20000000-0000-0000-0000-0000000000a3', null, null, '2026-06-02', 'Shared shop', '');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id, share_amount) values
  ('30000000-0000-0000-0000-0000000000a4', 'expense', 800, '20000000-0000-0000-0000-0000000000a1', '2026-06-03', 'Taxi', '10000000-0000-0000-0000-000000000001', 300);
insert into public.qadr_net_worth_items (id, name, current_value) values ('50000000-0000-0000-0000-0000000000a1', 'Car', 100);
grant all on codes to authenticated;
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000b1', 'B bank');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee) values
  ('30000000-0000-0000-0000-0000000000b1', 'expense', 700, '20000000-0000-0000-0000-0000000000b1', '2026-06-01', 'B shop');
insert into public.qadr_net_worth_items (id, name, current_value) values ('50000000-0000-0000-0000-0000000000b1', 'Boat', 200);

set role service_role;

-- Opening a key -----------------------------------------------------------------------
create or replace function pg_temp.open(w text) returns jsonb language sql as
  $$ select public.qadr_api_open((select encode(extensions.digest(j->>'key', 'sha256'), 'hex') from made where who = w)) $$;
select pg_temp.expect(pg_temp.open('a') @> '{"status":"ok","user_id":"00000000-0000-0000-0000-00000000000a","scopes":["accounts","days"]}',
  'a key opens as its owner with its permissions');
select pg_temp.expect((select last_used_at is not null from public.qadr_api_keys where name = 'Tracker'), 'its last use is recorded');
select pg_temp.expect(public.qadr_api_open('nope') = '{"status":"unknown"}', 'an unknown key is refused');
do $$ begin for i in 1..59 loop perform pg_temp.open('a'); end loop; end $$;
select pg_temp.expect(pg_temp.open('a')->>'status' = 'limited', 'the 61st request in a minute is refused');
select pg_temp.expect(pg_temp.open('b')->>'status' = 'ok', 'another key has its own limit');
update public.qadr_api_keys set window_start = now() - interval '61 seconds' where name = 'Tracker';
select pg_temp.expect(pg_temp.open('a')->>'status' = 'ok', 'it works again a minute later');
update public.qadr_api_keys set expires_at = now() where name = 'Tracker';
select pg_temp.expect(pg_temp.open('a')->>'status' = 'expired', 'an ended key is refused');

-- Reads stay with their person ----------------------------------------------------------
\set a '\'00000000-0000-0000-0000-00000000000a\''
\set b '\'00000000-0000-0000-0000-00000000000b\''
\set c '\'00000000-0000-0000-0000-00000000000c\''
\set home '\'10000000-0000-0000-0000-000000000001\''
create temp table led as select public.qadr_api_ledger(:a, null, null, null) as a,
  public.qadr_api_ledger(:b, null, null, null) as b, public.qadr_api_ledger(:b, :home, null, null) as home;
select pg_temp.expect((select pg_temp.ids(a->'accounts') = 'a1,a2,a3' and pg_temp.ids(a->'transactions') = 'a1,a2,a3,a4'
  and pg_temp.ids(a->'categories') = 'a1' and a->'expenses' = '[]' from led), 'A''s ledger has only A''s accounts');
select pg_temp.expect((select pg_temp.ids(b->'accounts') = 'b1' and pg_temp.ids(b->'transactions') = 'b1'
  and b->'categories' = '[]' from led), 'B''s ledger leaves out what A shared');
select pg_temp.expect((select a::text not like '%Shop%' and a::text not like '%private note%' from led), 'the ledger has no payees or notes');
select pg_temp.expect((select pg_temp.ids(home->'accounts') = 'a3' and pg_temp.ids(home->'transactions') = 'a3'
  and jsonb_array_length(home->'expenses') = 1 and home->'expenses'->0->>'amount' = '300' from led),
  'the home has its account and only the shared part of a personal card');
select pg_temp.expect(public.qadr_api_ledger(:c, :home, null, null) is null, 'a stranger can''t read the home');
select pg_temp.expect(public.qadr_api_households(:c) = '[]' and jsonb_array_length(public.qadr_api_households(:b)) = 1, 'homes are listed for members only');
select pg_temp.expect(pg_temp.ids(public.qadr_api_ledger(:a, null, '2026-06-02', '2026-06-02')->'transactions') = 'a2,a3', 'dates limit the ledger');
select pg_temp.expect(pg_temp.ids(public.qadr_api_net_worth(:a)->'items') = 'a1', 'net worth has only A''s items');

create temp table tx as select public.qadr_api_transactions(:a, '2026-06-01', '2026-06-30', null, null, 2) as p1,
  public.qadr_api_transactions(:a, '2026-06-01', '2026-06-30', '2026-06-02', '30000000-0000-0000-0000-0000000000a2', 9) as p2;
select pg_temp.expect((select pg_temp.ids(p1) = 'a1,a2' and pg_temp.ids(p2) = 'a3,a4' from tx), 'pages follow on without gaps');
select pg_temp.expect((select p1->1 @> '{"amount":3673,"currency":"AED","to_amount":1000,"to_currency":"USD"}'
  and p2->1->>'household_amount' = '300' and p1::text not like '%private note%' from tx), 'both sides of a transfer and the shared part are given');
select pg_temp.expect(pg_temp.ids(public.qadr_api_transactions(:b, '2026-06-01', '2026-06-30', null, null, 9)) = 'b1', 'B''s list has only B''s accounts');

-- Leaving and deleting --------------------------------------------------------------------
delete from public.qadr_household_members where user_id = :b;
select pg_temp.expect(public.qadr_api_ledger(:b, :home, null, null) is null, 'someone who left can''t read the home');
set role authenticated;
select pg_temp.as_user('0a');
delete from public.qadr_api_keys where name = 'Tracker';
set role service_role;
select pg_temp.expect(pg_temp.open('a')->>'status' = 'unknown', 'a key stops working at once when it is turned off');
reset role;
\echo PASSED
