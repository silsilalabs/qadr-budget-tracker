-- Targeted SQL authorization & privacy tests for personal-card household
-- attribution: two household members with different roles (owner/editor vs
-- viewer), a second household that must not see the data, same-name
-- categories across workspaces, attribution lifecycle, and older-client/backup
-- guards.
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
  ('00000000-0000-0000-0000-00000000000b', 'editor@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'viewer@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'otherhome@example.test');
create table fixture_attr_codes (recipient text, code text);
grant all on fixture_attr_codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
-- Two households: H1 and H2.
insert into public.qadr_households (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Home'),
  ('10000000-0000-0000-0000-000000000002', 'Second Home');
insert into fixture_attr_codes select 'b', public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'editor')->>'invite_code';
insert into fixture_attr_codes select 'c', public.qadr_household_invite('10000000-0000-0000-0000-000000000001', 'viewer')->>'invite_code';
insert into fixture_attr_codes select 'd', public.qadr_household_invite('10000000-0000-0000-0000-000000000002', 'editor')->>'invite_code';

-- Accounts for Owner A: personal card (name hidden by default), joint owned account, shared-in personal account.
insert into public.qadr_accounts (id, name, type, opening_balance, opening_date, household_id, household_owned, share_name_with_household) values
  ('20000000-0000-0000-0000-0000000000a1', 'Personal Visa', 'credit_card', -50000, '2026-11-01', null, false, false),
  ('20000000-0000-0000-0000-0000000000a2', 'Joint Checking', 'current', 100000, '2026-11-01', '10000000-0000-0000-0000-000000000001', true, false),
  ('20000000-0000-0000-0000-0000000000a3', 'Shared Personal Card', 'credit_card', 0, '2026-11-01', '10000000-0000-0000-0000-000000000001', false, false);

-- Personal category with same name "Groceries" as household categories.
insert into public.qadr_categories (id, name) values
  ('40000000-0000-0000-0000-000000000010', 'Groceries');

-- Unrelated private transaction + split + income + transfer on Personal Visa.
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, notes, category_id) values
  ('30000000-0000-0000-0000-000000000001', 'expense', 15000, '20000000-0000-0000-0000-0000000000a1', '2026-12-01', 'Private Clinic', 'secret medical note', '40000000-0000-0000-0000-000000000010'),
  ('30000000-0000-0000-0000-000000000002', 'expense', 20000, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Carrefour', 'personal receipt note', null),
  ('30000000-0000-0000-0000-000000000003', 'income', 5000, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Cashback', '', null);
insert into public.qadr_transactions (id, type, amount, account_id, date, payee, splits) values
  ('30000000-0000-0000-0000-000000000004', 'expense', 10000, '20000000-0000-0000-0000-0000000000a1', '2026-12-02', 'Split store', '[{"category_id":null,"amount":10000}]');
insert into public.qadr_transactions (id, type, amount, account_id, date, payee) values
  ('30000000-0000-0000-0000-000000000005', 'expense', 8000, '20000000-0000-0000-0000-0000000000a3', '2026-12-02', 'Already shared account');

-- Join B (editor H1), C (viewer H1), D (editor H2).
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_attr_codes where recipient = 'b'));
insert into public.qadr_accounts (id, name, type) values ('20000000-0000-0000-0000-0000000000b1', 'B Card', 'credit_card');
select pg_temp.as_user('0c');
select public.qadr_household_join((select code from fixture_attr_codes where recipient = 'c'));
insert into public.qadr_accounts (id, name, type) values ('20000000-0000-0000-0000-0000000000c1', 'C Card', 'credit_card');
select pg_temp.as_user('0d');
select public.qadr_household_join((select code from fixture_attr_codes where recipient = 'd'));
insert into public.qadr_accounts (id, name, type) values ('20000000-0000-0000-0000-0000000000d1', 'D Card', 'credit_card');

reset role;
-- Seed owned same-name "Groceries" in H1 and H2, plus "Utilities" in H1.
insert into public.qadr_categories (id, name, user_id, household_id, household_owned) values
  ('40000000-0000-0000-0000-000000000001', 'Groceries', null, '10000000-0000-0000-0000-000000000001', true),
  ('40000000-0000-0000-0000-000000000002', 'Utilities', null, '10000000-0000-0000-0000-000000000001', true),
  ('40000000-0000-0000-0000-000000000009', 'Groceries', null, '10000000-0000-0000-0000-000000000002', true);

set role authenticated;
select pg_temp.as_user('0a');
select pg_temp.expect((public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_attribute_personal_expenses')::boolean,
  'household owner gets personal-card attribution capability with no enrolment step');

-- 2. Wrong-household, personal-category, split, income, already-shared rejections.
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000009')$$,
  '42501', 'wrong-household same-name category is rejected');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000010')$$,
  '42501', 'personal same-name category cannot be used as household-owned');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'income cannot be attributed');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'split expense cannot be attributed');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001')$$,
  '23514', 'account already shared into household cannot be attributed again');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', 25000)$$,
  '23514', 'share amount cannot exceed expense amount');

-- 3. Attribute existing personal-card expense (partial share: 120 of 200 AED) + atomic create new attributed expense (180 AED full).
with updated as (
  select * from public.qadr_attribute_personal_expense(
    '30000000-0000-0000-0000-000000000002',
    '10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    12000
  )
)
select pg_temp.expect(
  (select id = '30000000-0000-0000-0000-000000000002'
      and account_id = '20000000-0000-0000-0000-0000000000a1'
      and amount = 20000
      and share_household_id = '10000000-0000-0000-0000-000000000001'
      and share_amount = 12000
      and category_id = '40000000-0000-0000-0000-000000000001'
   from updated),
  'existing personal card expense attributed in place with same ID and account'
);

with created as (
  select * from public.qadr_create_personal_attributed_expense(
    '10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-0000000000a1',
    18000,
    '2026-12-03',
    'Spinneys',
    'private shopping memo',
    18000
  )
)
select pg_temp.expect(
  (select account_id = '20000000-0000-0000-0000-0000000000a1'
      and share_household_id = '10000000-0000-0000-0000-000000000001'
      and share_amount = 18000
      and category_id = '40000000-0000-0000-0000-000000000001'
   from created),
  'new personal card expense created atomically with household-owned category'
);

-- 4. Privacy checks: Editor B and Viewer C see ONLY projected qadr_household_expenses, NEVER A's card, balance, notes, or private tx.
select pg_temp.as_user('0b');
select pg_temp.expect((select count(*) from public.qadr_household_expenses where household_id = '10000000-0000-0000-0000-000000000001' and status = 'open') = 2,
  'editor B sees exactly 2 open household expense projections');
select pg_temp.expect((select sum(amount) from public.qadr_household_expenses where household_id = '10000000-0000-0000-0000-000000000001' and status = 'open') = 30000,
  'editor B sees only the shared amounts (12000 + 18000 = 30000), not full 20000');
select pg_temp.expect((select count(*) from public.qadr_household_expenses where paid_from_label is not null or note <> '') = 0,
  'hidden card name and private notes never leak to household');
select pg_temp.expect(not exists (select 1 from public.qadr_accounts where id = '20000000-0000-0000-0000-0000000000a1'),
  'editor B cannot see A''s personal card or balance');
select pg_temp.expect(not exists (select 1 from public.qadr_transactions where account_id = '20000000-0000-0000-0000-0000000000a1'),
  'category ID alone never grants editor B access to A''s personal transactions');
select pg_temp.fails($$select public.qadr_attribute_personal_expense('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002')$$,
  'P0002', 'editor B cannot alter attribution on A''s personal card');

-- Viewer C: can read household expense projections and owned categories, cannot attribute even on C's own card.
select pg_temp.as_user('0c');
select pg_temp.expect(not (public.qadr_owned_category_capability('10000000-0000-0000-0000-000000000001')->>'can_attribute_personal_expenses')::boolean,
  'viewer C has read-only capability');
select pg_temp.expect((select count(*) from public.qadr_household_expenses where status = 'open') = 2,
  'viewer C sees household expense projections for budget visibility');
select pg_temp.expect(not exists (select 1 from public.qadr_transactions where account_id = '20000000-0000-0000-0000-0000000000a1'),
  'viewer C never sees A''s personal transactions');
select pg_temp.fails($$select public.qadr_create_personal_attributed_expense('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000c1', 5000, '2026-12-03', 'Viewer try')$$,
  '42501', 'viewer C cannot create attributed personal expense for H1');

-- Nonmember D (member of Second Home only): sees NOTHING from H1.
select pg_temp.as_user('0d');
select pg_temp.expect((select count(*) from public.qadr_household_expenses) = 0,
  'second household member D sees zero expenses from H1');
select pg_temp.fails($$select * from public.qadr_list_owned_categories('10000000-0000-0000-0000-000000000001')$$,
  '42501', 'second household member D cannot list H1 owned categories');
select pg_temp.fails($$select public.qadr_create_personal_attributed_expense('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000d1', 5000, '2026-12-03', 'Outsider try')$$,
  '42501', 'nonmember D cannot attribute to H1');

-- 5. Reclassify, edit, older-client protections, and remove attribution without duplicating.
select pg_temp.as_user('0a');
-- Older-client direct updates/inserts/bulk-definer cannot drop or forge owned links.
select pg_temp.fails($$insert into public.qadr_transactions (type, amount, account_id, date, category_id, share_household_id)
  values ('expense', 1000, '20000000-0000-0000-0000-0000000000a1', '2026-12-04', '40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')$$,
  '23514', 'direct legacy insert with owned category is blocked');
select pg_temp.fails($$update public.qadr_transactions set category_id = null where id = '30000000-0000-0000-0000-000000000002'$$,
  '23514', 'older client direct clear of owned category is blocked');
select pg_temp.fails($$update public.qadr_transactions set share_household_id = null where id = '30000000-0000-0000-0000-000000000002'$$,
  '23514', 'older client direct unshare without removing owned category is blocked');
select pg_temp.fails($$select public.qadr_update_transactions('[{"id":"30000000-0000-0000-0000-000000000002","category_id":null}]')$$,
  '23514', 'legacy bulk definer cannot drop owned category link');
select pg_temp.fails($$select public.qadr_share_account('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001')$$,
  '23514', 'sharing personal card into household while owned links exist is blocked');

-- Reclassify to Utilities (same household) and update payee: updates existing projection row in place.
select public.qadr_attribute_personal_expense(
  '30000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000002',
  15000
);
update public.qadr_transactions set payee = 'Carrefour Hypermarket' where id = '30000000-0000-0000-0000-000000000002';
select pg_temp.as_user('0b');
select pg_temp.expect(
  (select count(*) = 1 and max(amount) = 15000 and max(payee) = 'Carrefour Hypermarket' and max(category_id::text) = '40000000-0000-0000-0000-000000000002'
   from public.qadr_household_expenses where transaction_id = '30000000-0000-0000-0000-000000000002' and status = 'open'),
  'reclassifying and editing updates single household projection row without duplication'
);

-- Remove household attribution back to personal Groceries: voids projection, preserves tx on card.
select pg_temp.as_user('0a');
with cleared as (
  select * from public.qadr_attribute_personal_expense(
    '30000000-0000-0000-0000-000000000002',
    null,
    '40000000-0000-0000-0000-000000000010',
    null
  )
)
select pg_temp.expect(
  (select id = '30000000-0000-0000-0000-000000000002'
      and account_id = '20000000-0000-0000-0000-0000000000a1'
      and share_household_id is null
      and share_amount is null
      and category_id = '40000000-0000-0000-0000-000000000010'
   from cleared),
  'removing attribution restores personal category without duplicating or moving money'
);
select pg_temp.as_user('0b');
select pg_temp.expect(
  (select count(*) from public.qadr_household_expenses where status = 'open') = 1
  and (select status from public.qadr_household_expenses where transaction_id = '30000000-0000-0000-0000-000000000002') = 'void',
  'removing attribution voids household projection immediately'
);

-- 6. Backup protection: even after opt-out & leaving H1, personal card tx with owned link still blocks legacy JSON backup until unlinked.
select pg_temp.as_user('0a');
-- Invite another owner? Or test with Editor B leaving after creating an attributed expense on B's card.
select pg_temp.as_user('0b');
with b_tx as (
  select * from public.qadr_create_personal_attributed_expense(
    '10000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000001',
    '20000000-0000-0000-0000-0000000000b1',
    9000,
    '2026-12-04',
    'B Groceries',
    '',
    9000
  )
)
select pg_temp.expect((select id is not null from b_tx), 'editor B attributes own personal card expense to H1');
select public.qadr_household_leave('10000000-0000-0000-0000-000000000001', null, keep_balance => true);
select pg_temp.expect(not public.qadr_can_roundtrip_portable_backup(),
  'departed member with retained owned-category personal tx is still protected from lossy JSON backup');
-- Departed member can still cleanly unlink their own personal card tx back to personal.
select public.qadr_attribute_personal_expense(
  (select id from public.qadr_transactions where account_id = '20000000-0000-0000-0000-0000000000b1' limit 1),
  null, null, null
);
select pg_temp.expect(public.qadr_can_roundtrip_portable_backup(),
  'after unlinking personal tx, departed member regains portable JSON backup');

reset role;
select pg_temp.expect(not exists (select 1 from public.qadr_owned_category_assignment_context),
  'scoped authorization context is empty after all operations');
\echo ALL PERSONAL CARD HOUSEHOLD ATTRIBUTION CHECKS PASSED
