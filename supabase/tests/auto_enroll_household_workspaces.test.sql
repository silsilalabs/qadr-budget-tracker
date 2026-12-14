-- Verifies that household workspaces (owned categories, owned budgets,
-- household expense assignment, and personal-card attribution) are enabled
-- for newly created households without manual SQL, while keeping membership,
-- role and privacy guardrails intact.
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
  ('00000000-0000-0000-0000-00000000000b', 'viewer@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'outsider@example.test');
create table fixture_auto_codes (recipient text, code text);
grant all on fixture_auto_codes to authenticated;

-- 1. Brand-new household created by a normal authenticated user works immediately.
set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name) values
  ('10000000-0000-0000-0000-000000000011', 'Future Home');
insert into fixture_auto_codes
  select 'b', public.qadr_household_invite('10000000-0000-0000-0000-000000000011', 'viewer')->>'invite_code';

select pg_temp.expect(
  (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'enabled')::boolean
  and (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'can_write')::boolean
  and (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'can_assign_expenses')::boolean
  and (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'can_attribute_personal_expenses')::boolean,
  'newly created household gets full category, assignment, and personal-card attribution capabilities automatically'
);

select pg_temp.expect(
  (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000011')->>'enabled')::boolean
  and (public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000011')->>'can_write')::boolean,
  'newly created household gets owned budget capabilities automatically'
);

-- Owner can create an owned category, budget, and personal-card attributed expense with zero superuser SQL.
insert into public.qadr_accounts (id, name, type) values
  ('20000000-0000-0000-0000-0000000000a1', 'Everyday Card', 'credit_card');

with cat as materialized (
  select * from public.qadr_save_owned_category('10000000-0000-0000-0000-000000000011', 'Groceries')
),
bud as materialized (
  select * from public.qadr_save_owned_budget_in_currency(
    '10000000-0000-0000-0000-000000000011', (select id from cat), 50000, 'AED', '2026-12'
  )
),
tx as materialized (
  select * from public.qadr_create_personal_attributed_expense(
    '10000000-0000-0000-0000-000000000011',
    (select id from cat),
    '20000000-0000-0000-0000-0000000000a1',
    12000,
    '2026-12-09',
    'Market',
    'private note'
  )
)
select pg_temp.expect(
  (select id from bud) is not null
  and (select share_household_id from tx) = '10000000-0000-0000-0000-000000000011'
  and (select category_id from tx) = (select id from cat),
  'owner can immediately create owned category, owned budget, and attributed personal-card expense'
);

-- 2. The pilot switches are gone: access follows membership and role alone.
select pg_temp.expect(to_regclass('public.qadr_owned_category_rollout') is null
  and to_regclass('public.qadr_owned_household_allowlist') is null,
  'no rollout switch or allowlist is left to drift from membership');

-- 3. Viewer stays read-only and never sees private card; outsider has zero access.
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_auto_codes where recipient = 'b'));
select pg_temp.expect(
  (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'enabled')::boolean
  and not (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'can_write')::boolean
  and not (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')->>'can_attribute_personal_expenses')::boolean,
  'viewer in auto-enrolled household is read-only'
);
select pg_temp.expect(
  (select count(*) from public.qadr_household_expenses where household_id = '10000000-0000-0000-0000-000000000011') = 1
  and (select count(*) from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000a1') = 0,
  'viewer sees projected household expense but never owner personal card'
);

select pg_temp.as_user('0c');
select pg_temp.fails($$select public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000011')$$, '42501',
  'outsider still has zero access to auto-enrolled household');

do $$ begin raise notice 'ALL AUTO-ENROLL HOUSEHOLD WORKSPACE CHECKS PASSED'; end $$;
