-- Deleting a household for everyone takes its name and, with several owners, all of them.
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
create table r (v jsonb);
grant all on r to authenticated;

set role authenticated;
-- A household with only A in it can still be deleted directly.
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000009', 'Solo');
delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000009';
select pg_temp.expect(not exists (select 1 from public.qadr_households where id = '10000000-0000-0000-0000-000000000009'),
  'a household with nobody else in it deletes directly');

-- Home: A owns, B joins as editor.
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Beach House');
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'owner'))->>'invite_code';
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes limit 1));

select pg_temp.as_user('0a');
select pg_temp.fails($$delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'$$,
  'a plain delete is refused while others are members');
select pg_temp.fails($$select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', 'beach')$$,
  'the typed name has to match');
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', 'Beach House')$$,
  'an editor can''t delete it');

-- C joins as a second owner: both owners must ask.
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes offset 1 limit 1));
select pg_temp.as_user('0a');
insert into r select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', '  beach house ');
select pg_temp.expect((select v = '{"deleted": false, "waiting_for": ["00000000-0000-0000-0000-00000000000c"]}' from r),
  'with two owners, the first ask waits for the other');
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) = 1 from public.qadr_household_delete_requests), 'members can see the pending ask');
-- A changes their mind, so C's ask alone isn't enough.
select pg_temp.as_user('0a');
select public.qadr_household_cancel_delete('10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('0c');
truncate r;
insert into r select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', 'Beach House');
select pg_temp.expect((select (v->>'deleted')::boolean = false from r), 'a cancelled ask no longer counts');
-- An old ask runs out after 7 days.
reset role;
insert into public.qadr_household_delete_requests (household_id, user_id, created)
  values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', now() - interval '8 days');
set role authenticated;
truncate r;
insert into r select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', 'Beach House');
select pg_temp.expect((select (v->>'deleted')::boolean = false from r), 'an ask older than 7 days has run out');
select pg_temp.as_user('0a');
truncate r;
insert into r select public.qadr_household_delete('10000000-0000-0000-0000-000000000001', 'Beach House');
select pg_temp.expect((select v = '{"deleted": true}' from r), 'once every owner asks, the household goes');
reset role;
select pg_temp.expect(not exists (select 1 from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'), 'it is gone');
select pg_temp.expect(not exists (select 1 from public.qadr_household_delete_requests), 'and so are the asks');
\echo ALL HOUSEHOLD DELETE SAFEGUARD CHECKS PASSED
