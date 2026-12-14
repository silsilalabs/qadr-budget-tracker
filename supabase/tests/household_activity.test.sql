-- The household activity feed: what's logged, who can read it, and that
-- nobody can write it directly.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
-- The kinds logged so far, oldest first.
create or replace function pg_temp.kinds() returns text language sql as
  $$ select coalesce(string_agg(kind, ',' order by created, id), '') from public.qadr_household_activity $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000e', 'e@example.test');
create table codes (who text, code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, settle_mode) values ('10000000-0000-0000-0000-000000000001', 'Home', 'split');
insert into codes select 'b', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'c', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-0000000000a1', 'A card');
select pg_temp.expect(pg_temp.kinds() = '', 'creating a household and inviting people logs nothing yet');

select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where who = 'b'));
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where who = 'c'));
select pg_temp.expect(pg_temp.kinds() = 'member_joined,member_joined', 'each join is logged');

select pg_temp.as_user('0a');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, share_household_id)
  values ('30000000-0000-0000-0000-000000000001', 'expense', 900, '20000000-0000-0000-0000-0000000000a1', '2026-06-01', 'Taxi',
          '10000000-0000-0000-0000-000000000001');
select pg_temp.expect((select details->>'payee' = 'Taxi' and (details->>'amount')::bigint = 900
                              and actor_id = '00000000-0000-0000-0000-00000000000a'
                         from public.qadr_household_activity where kind = 'expense_shared'),
  'sharing an expense logs the payee, amount and who paid');
update public.qadr_transactions set payee = 'Taxi home' where id = '30000000-0000-0000-0000-000000000001';
select pg_temp.expect((select count(*) from public.qadr_household_activity where kind = 'expense_shared') = 1,
  'editing a shared expense doesn''t log it again');

select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
  note => 'Paid in cash');
select pg_temp.expect((select details->>'to_user' = '00000000-0000-0000-0000-00000000000a' and (details->>'amount')::bigint = 300
                         from public.qadr_household_activity where kind = 'settled'),
  'a settle-up is logged with who paid whom');
-- C settles their part too, so removing them later leaves no open balance.
select public.qadr_household_settle('10000000-0000-0000-0000-000000000001', 300,
  '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c',
  note => 'Paid in cash');

select public.qadr_household_set_role((select id from public.qadr_household_members
  where user_id = '00000000-0000-0000-0000-00000000000c'), 'viewer');
select pg_temp.expect((select details->>'from' = 'editor' and details->>'to' = 'viewer'
                              and actor_id = '00000000-0000-0000-0000-00000000000a'
                         from public.qadr_household_activity where kind = 'role_changed'),
  'a role change is logged with the old and new role and who changed it');

select public.qadr_household_remove_member((select id from public.qadr_household_members
  where user_id = '00000000-0000-0000-0000-00000000000c'));
select pg_temp.expect(exists (select 1 from public.qadr_household_activity where kind = 'member_removed'
                               and subject_id = '00000000-0000-0000-0000-00000000000c'),
  'removing someone is logged as a removal');

-- Reading and writing.
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_household_activity) =
                      (select count(*) from public.qadr_household_activity where household_id = '10000000-0000-0000-0000-000000000001')
                      and (select count(*) from public.qadr_household_activity) >= 6,
  'members read their household''s activity');
select pg_temp.fails($$insert into public.qadr_household_activity (household_id, kind)
  values ('10000000-0000-0000-0000-000000000001', 'settled')$$, 'members can''t add activity themselves');
select pg_temp.fails($$delete from public.qadr_household_activity$$, 'or delete it');
select pg_temp.fails($$select public.qadr_household_log('10000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-00000000000b', 'settled', null, '{}')$$, 'or call the logging function');
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_household_activity) = 0, 'someone who was removed sees none of it');
select pg_temp.as_user('0e');
select pg_temp.expect((select count(*) from public.qadr_household_activity) = 0, 'and nor does a stranger');

select pg_temp.as_user('0b');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.expect(exists (select 1 from public.qadr_household_activity where kind = 'member_left'
                               and subject_id = '00000000-0000-0000-0000-00000000000b'),
  'leaving is logged as leaving');

-- Someone deleting their own account: the login goes first and the membership
-- row cascades while auth.uid() still names it.
set role authenticated;
select pg_temp.as_user('0a');
insert into codes select 'e', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
select pg_temp.as_user('0e');
select public.qadr_household_join((select code from codes where who = 'e'));
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000e';
select pg_temp.expect(exists (select 1 from public.qadr_household_activity where kind = 'member_left'
                               and subject_id = '00000000-0000-0000-0000-00000000000e' and actor_id is null),
  'deleting your account still works, and the leaving is logged with no actor');

set role authenticated;
select pg_temp.as_user('0a');
delete from public.qadr_households where id = '10000000-0000-0000-0000-000000000001';
reset role;
select pg_temp.expect((select count(*) from public.qadr_household_activity) = 0, 'deleting the household deletes its activity');

do $$ begin raise notice 'ALL HOUSEHOLD ACTIVITY CHECKS PASSED'; end $$;
