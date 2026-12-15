\set ON_ERROR_STOP 1
-- store/reviewer-seed.sql: needs the reviewer user, fills it, re-runs cleanly, leaves others alone.
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'someone@example.test');
insert into public.qadr_accounts (id, user_id, name) values ('20000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e1', 'Everyday account');

\set ON_ERROR_STOP 0
\ir ../../store/reviewer-seed.sql
\set ON_ERROR_STOP 1
select pg_temp.expect(not exists (select 1 from public.qadr_accounts a join auth.users u on u.id = a.user_id where u.email = 'reviewer@testemail.com'),
  'seed refuses to run before the reviewer user exists');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e2', 'reviewer@testemail.com');
\ir ../../store/reviewer-seed.sql
\ir ../../store/reviewer-seed.sql

select pg_temp.expect((select count(*) from public.qadr_accounts where user_id = '00000000-0000-0000-0000-0000000000e2') = 3, 'three accounts after two runs');
select pg_temp.expect((select count(*) from public.qadr_categories where user_id = '00000000-0000-0000-0000-0000000000e2') = 7, 'seven categories after two runs');
select pg_temp.expect((select count(*) from public.qadr_transactions where user_id = '00000000-0000-0000-0000-0000000000e2') = 34, '34 transactions after two runs');
select pg_temp.expect((select count(*) from public.qadr_budgets where user_id = '00000000-0000-0000-0000-0000000000e2') = 5, 'five budgets');
select pg_temp.expect((select count(*) from public.qadr_recurring where user_id = '00000000-0000-0000-0000-0000000000e2') = 1, 'one recurring payment');
select pg_temp.expect((select onboarding->>'status' from public.qadr_user_settings where user_id = '00000000-0000-0000-0000-0000000000e2') = 'completed', 'guided tour marked done');
select pg_temp.expect((select max(date) - min(date) from public.qadr_transactions where user_id = '00000000-0000-0000-0000-0000000000e2') = 28, 'transactions span the last four weeks');
select pg_temp.expect(exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000e1'), 'other users keep their data');
