-- Runs AFTER 20261210000000_household_roles.sql. Every check raises on failure.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create or replace function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create or replace function pg_temp.fails(q text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then raise notice 'ok: % (%)', what, sqlerrm; return; end;
     raise exception 'FAILED: % (no error)', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

set role authenticated;

-- Backfill: the creator is an active owner, B an editor.
select pg_temp.as_user('0a');
select pg_temp.expect(public.qadr_is_household_owner('10000000-0000-0000-0000-000000000001'), 'creator is an owner member');

-- Outsider sees nothing.
select pg_temp.as_user('0c');
select pg_temp.expect((select count(*) from public.qadr_households) = 0, 'outsider sees no household');
select pg_temp.expect((select count(*) from public.qadr_household_members) = 0, 'outsider sees no members');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 0, 'outsider sees no shared accounts');

-- Editors can't invite or change roles.
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_household_invite('10000000-0000-0000-0000-000000000001')$$, 'editor cannot invite');
select pg_temp.fails($$select public.qadr_household_set_role((select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b'), 'owner')$$, 'editor cannot promote self');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 2, 'editor sees both shared accounts');
update public.qadr_households set name = 'Hacked';
select pg_temp.expect((select name from public.qadr_households) = 'Home', 'editor cannot rename');

-- Owner makes B an owner; B can now invite.
select pg_temp.as_user('0a');
select public.qadr_household_set_role((select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b'), 'owner');
select pg_temp.as_user('0b');
create temp table codes as select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer'))->>'invite_code' as code;
select pg_temp.expect((select code from codes) is not null, 'second owner can invite');

-- A leaves while B is an owner: no successor needed, household survives, A's account returns.
select pg_temp.as_user('0a');
select pg_temp.expect((public.qadr_household_leave('10000000-0000-0000-0000-000000000001'))->>'deleted' = 'false', 'household survives A leaving');
select pg_temp.expect((select count(*) from public.qadr_households) = 0, 'A no longer sees the household');
select pg_temp.expect((select household_id from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000a') is null, 'A''s shared account returned private');
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000b'), 'A cannot see B''s account after leaving');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date) values ('expense', 100, '20000000-0000-0000-0000-00000000000b', current_date)$$, 'former creator cannot write to household account');
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 1, 'B only sees own account now');
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'active') = 1, 'B is the only active member');

-- Re-running the migration must not bring the departed creator back.
reset role;
\ir ../migrations/20261210000000_household_roles.sql
-- Later migrations replace some of its functions; bring those back too.
\ir ../migrations/20261218000400_household_leave_with_balance.sql
set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((select count(*) from public.qadr_households) = 0, 're-running the migration does not restore a departed creator');
select pg_temp.as_user('0b');

-- Last owner with others present must name a successor.
select pg_temp.as_user('0d');
select public.qadr_household_join((select code from codes));
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_household_leave('10000000-0000-0000-0000-000000000001')$$, 'last owner must name a successor');
select pg_temp.fails($$select public.qadr_household_set_role((select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b'), 'editor')$$, 'last owner cannot demote self');
select pg_temp.expect((public.qadr_household_leave('10000000-0000-0000-0000-000000000001',
  (select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000d')))->>'deleted' = 'false', 'B leaves naming D');
select pg_temp.as_user('0d');
select pg_temp.expect(public.qadr_is_household_owner('10000000-0000-0000-0000-000000000001'), 'D (a viewer) took over as owner');
select pg_temp.expect((select count(*) from public.qadr_accounts) = 0, 'D does not see B''s returned account');

-- Invites: expiry and email lock.
truncate codes;
insert into codes select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor', 'B@Example.test'))->>'invite_code';
select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_household_join((select code from codes))$$, 'email-locked invite refuses another email');
select pg_temp.as_user('0d');
select public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor');
reset role;
update public.qadr_household_members set invite_expires_at = now() - interval '1 minute' where status = 'pending' and invite_email is null;
set role authenticated;
reset role;
select pg_temp.expect((select count(*) from public.qadr_household_members where status = 'pending' and invite_expires_at < now()) >= 1, 'an expired invite exists');
set role authenticated;
select pg_temp.as_user('0c');
do $$ declare c text; begin
  reset role; select invite_code into c from public.qadr_household_members where status = 'pending' and invite_expires_at < now() limit 1;
  set role authenticated;
  begin perform public.qadr_household_join(c); raise exception 'FAILED: expired invite joined';
  exception when others then if sqlerrm like 'FAILED%' then raise; end if; raise notice 'ok: expired invite refused (%)', sqlerrm; end;
end $$;

-- The email-locked invite works for the right person; non-owner can't remove.
select pg_temp.as_user('0b');
reset role;
create temp table c2 as select invite_code as code from public.qadr_household_members where invite_email = 'b@example.test';
grant select on c2 to authenticated;
set role authenticated;
select public.qadr_household_join((select code from c2));
select pg_temp.fails($$select public.qadr_household_remove_member((select id from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000d'))$$, 'editor cannot remove members');

-- Deleting the only owner's login promotes the remaining member.
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000d';
select pg_temp.expect(exists (select 1 from public.qadr_households where id = '10000000-0000-0000-0000-000000000001'), 'household survives its owner''s login being deleted');
select pg_temp.expect((select role from public.qadr_household_members where user_id = '00000000-0000-0000-0000-00000000000b') = 'owner', 'remaining member promoted to owner');

-- The last member leaving deletes the household; their account returns.
set role authenticated;
select pg_temp.as_user('0b');
select public.qadr_share_account('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001');
select pg_temp.expect((public.qadr_household_leave('10000000-0000-0000-0000-000000000001'))->>'deleted' = 'true', 'last member leaving deletes the household');
select pg_temp.expect((select household_id from public.qadr_accounts where id = '20000000-0000-0000-0000-00000000000b') is null, 'account private again');

-- A brand-new household: creator sees it on insert and becomes owner.
select pg_temp.as_user('0c');
do $$ declare got uuid; begin
  insert into public.qadr_households (name) values ('New') returning id into got;
  perform pg_temp.expect(got is not null, 'creator gets the new household back');
end $$;
select pg_temp.expect((select count(*) from public.qadr_household_members where role = 'owner') = 1, 'creator is owner of the new household');
reset role;
\echo ALL HOUSEHOLD ROLE CHECKS PASSED
