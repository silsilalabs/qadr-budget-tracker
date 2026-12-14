-- Runs BEFORE 20261210000000_household_roles.sql: an old-style household.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'd@example.test');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-00000000000a', 'A joint-ish');
select public.qadr_share_account('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001');
create temp table invite_code as select (public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor'))->>'invite_code' as code;
grant select on invite_code to authenticated;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select public.qadr_household_join((select code from invite_code));
insert into public.qadr_accounts (id, name) values ('20000000-0000-0000-0000-00000000000b', 'B card');
select public.qadr_share_account('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000001');
reset role;
