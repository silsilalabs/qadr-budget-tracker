-- Rules that send personal expenses to a household-owned category: an editor
-- of that household may save one, a viewer or an outsider may not, and the
-- link can always be cleared.
\set ON_ERROR_STOP 1
create function pg_temp.as_user(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000' || u, false) $$;
create function pg_temp.expect(ok boolean, what text) returns void language plpgsql as
  $$ begin if not coalesce(ok, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;
create function pg_temp.fails(q text, code text, what text) returns void language plpgsql as
  $$ begin begin execute q; exception when others then
     if sqlstate <> code then raise; end if; raise notice 'ok: %', what; return;
     end; raise exception 'FAILED: %', what; end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'outsider@example.test');
create table fixture_rule_codes (recipient text, code text);
grant all on fixture_rule_codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values ('10000000-0000-0000-0000-000000000001', 'Home');
insert into fixture_rule_codes select 'c', public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer')->>'invite_code';
insert into public.qadr_categories (id, name) values ('40000000-0000-0000-0000-000000000010', 'Shopping');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_rule_codes where recipient = 'c'));

reset role;
insert into public.qadr_categories (id, name, user_id, household_id, household_owned) values
  ('40000000-0000-0000-0000-000000000001', 'Food', null, '10000000-0000-0000-0000-000000000001', true);

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_rules (id, name, enabled, priority, match_field, match_type, pattern, set_category_id) values
  ('50000000-0000-0000-0000-000000000001', 'Sample Mart', true, 100, 'payee', 'contains', 'sample mart', '40000000-0000-0000-0000-000000000001');
select pg_temp.expect(exists (select 1 from public.qadr_rules where id = '50000000-0000-0000-0000-000000000001'
  and set_category_id = '40000000-0000-0000-0000-000000000001'), 'editor saves a rule pointing at a household category');
update public.qadr_rules set set_category_id = '40000000-0000-0000-0000-000000000010' where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.expect((select set_category_id from public.qadr_rules where id = '50000000-0000-0000-0000-000000000001')
  = '40000000-0000-0000-0000-000000000010', 'the rule can move back to a personal category');
update public.qadr_rules set set_category_id = '40000000-0000-0000-0000-000000000001' where id = '50000000-0000-0000-0000-000000000001';
update public.qadr_rules set set_category_id = null where id = '50000000-0000-0000-0000-000000000001';
select pg_temp.expect((select set_category_id from public.qadr_rules where id = '50000000-0000-0000-0000-000000000001') is null,
  'clearing a household link is allowed');

-- Still no direct household category on a plain transaction insert.
insert into public.qadr_accounts (id, name, type) values ('20000000-0000-0000-0000-0000000000a1', 'Card', 'credit_card');
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, payee, category_id)
  values ('expense', 100, '20000000-0000-0000-0000-0000000000a1', '2026-12-01', 'x', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'a plain transaction insert still cannot use a household category');

select pg_temp.as_user('0c');
select pg_temp.fails($$insert into public.qadr_rules (name, enabled, priority, match_field, match_type, pattern, set_category_id)
  values ('v', true, 100, 'payee', 'contains', 'v', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'a viewer cannot point a rule at the household category');

select pg_temp.as_user('0d');
select pg_temp.fails($$insert into public.qadr_rules (name, enabled, priority, match_field, match_type, pattern, set_category_id)
  values ('o', true, 100, 'payee', 'contains', 'o', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'an outsider cannot point a rule at the household category');
reset role;
select 'PASSED';
