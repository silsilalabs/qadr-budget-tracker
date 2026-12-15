-- Household owners can change the household's currency.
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
 ('00000000-0000-0000-0000-00000000000a','a@example.test'),
 ('00000000-0000-0000-0000-00000000000b','b@example.test');
create table fixture_codes (code text);
grant all on fixture_codes to authenticated;

set role authenticated;
select pg_temp.as_user('0a');
insert into public.qadr_households (id, name, currency) values
 ('10000000-0000-0000-0000-000000000001','Home','AED'),
 ('10000000-0000-0000-0000-000000000002','Empty home','AED');
insert into fixture_codes select public.qadr_household_invite('10000000-0000-0000-0000-000000000001','editor')->>'invite_code';
reset role;
insert into public.qadr_categories (id,name,user_id,household_id,household_owned) values
 ('40000000-0000-0000-0000-000000000001','Groceries',null,'10000000-0000-0000-0000-000000000001',true),
 ('40000000-0000-0000-0000-000000000002','Rent',null,'10000000-0000-0000-0000-000000000001',true);
set role authenticated;
select pg_temp.as_user('0b');
select public.qadr_household_join((select code from fixture_codes));
select pg_temp.as_user('0a');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',100000,'2027-01');
select public.qadr_save_owned_budget('10000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002',367250,'2027-01');

-- Editors can't, and a household with budgets needs a rate.
select pg_temp.as_user('0b');
select pg_temp.fails($$select public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','AED','USD',0.2723)$$,
  '42501','an editor cannot change the household currency');
select pg_temp.as_user('0a');
select pg_temp.fails($$update public.qadr_households set currency = 'USD' where id = '10000000-0000-0000-0000-000000000001'$$,
  '23514','a plain update is still blocked while the household owns budgets');
select pg_temp.fails($$select public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','AED','USD',null)$$,
  '22023','with budgets and no rate, the currency stays');
select pg_temp.fails($$select public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','USD','EUR',1.1)$$,
  '23514','a change from a currency the owner did not see is refused');
select pg_temp.fails($$select public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','AED','dollars',1)$$,
  '22023','a bad currency code is refused');

-- AED 1,000.00 at 0.2723 is USD 272.30; AED 3,672.50 is USD 1,000.02.
select pg_temp.expect((public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','aed','usd',0.2723)).currency = 'USD',
  'the owner changes the currency with a rate');
select pg_temp.expect((select array_agg(amount order by amount) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = array[27230,100002]::bigint[],
  'owned budgets are converted at the confirmed rate');
select pg_temp.expect((public.qadr_owned_budget_capability('10000000-0000-0000-0000-000000000001')->>'currency') = 'USD',
  'the budget capability reports the new currency');

-- USD to JPY: 2 decimals to none. USD 272.30 at 150 is JPY 40,845.
select pg_temp.expect((public.qadr_set_household_currency('10000000-0000-0000-0000-000000000001','USD','JPY',150)).currency = 'JPY',
  'a change to a currency with no decimals works');
select pg_temp.expect((select min(amount) from public.qadr_list_owned_budgets('10000000-0000-0000-0000-000000000001')) = 40845,
  'budget minor units follow the new currency''s decimals');

-- The permit does not outlive the change.
select pg_temp.fails($$update public.qadr_households set currency = 'AED' where id = '10000000-0000-0000-0000-000000000001'$$,
  '23514','a later plain update is blocked again');

-- A household with no budgets needs no rate; the same currency is a no-op.
select pg_temp.expect((public.qadr_set_household_currency('10000000-0000-0000-0000-000000000002','AED','EUR',null)).currency = 'EUR',
  'a household without budgets changes with no rate');
select pg_temp.expect((public.qadr_set_household_currency('10000000-0000-0000-0000-000000000002','EUR','EUR',null)).currency = 'EUR',
  'picking the same currency changes nothing');
reset role;
select pg_temp.expect((select count(*) from qadr_workspace_moves.permits) = 0, 'no permits are left behind');

select 'PASSED';
