-- Pending invites (and their codes) are visible only to owners.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');
create table codes (role text, code text);
grant all on codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into codes select 'editor', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code';
insert into codes select 'viewer', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code';
insert into codes select 'owner', (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'owner'))->>'invite_code';
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from codes where role = 'editor'));
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from codes where role = 'viewer'));

select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'pending') = 1, 'an owner sees the pending invite');
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'active') = 3, 'an owner sees every member');

select pg_temp.as_user('0c');
select pg_temp.expect(not exists (select 1 from public.qadr_household_members where status = 'pending'), 'a viewer doesn''t see pending invites');
select pg_temp.expect(not exists (select 1 from public.qadr_household_members where invite_code is not null), 'a viewer sees no invite codes');
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'active') = 3, 'a viewer still sees the members');

select pg_temp.as_user('0b');
select pg_temp.expect(not exists (select 1 from public.qadr_household_members where status = 'pending'), 'an editor doesn''t see pending invites');

select pg_temp.as_user('0d');
select pg_temp.expect(not exists (select 1 from public.qadr_household_members), 'an outsider sees nothing');

-- B becomes an owner and can now see (and revoke) invites.
select pg_temp.as_user('0a');
select public.qadr_household_set_role((select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b'), 'owner');
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'pending') = 1, 'a new owner sees the pending invite');
delete from public.qadr_household_members where status = 'pending';
select pg_temp.expect(not exists (select 1 from public.qadr_household_members where status = 'pending'), 'an owner can revoke it');
reset role;
\echo ALL INVITE PRIVACY CHECKS PASSED
