-- Sample data for the Google Play reviewer account.
--
-- 1. In Supabase, open Authentication > Users > Add user and create
--    reviewer@testemail.com with a password you choose (tick "Auto Confirm User").
-- 2. Paste this whole file into the SQL editor and run it.
--
-- It resets that one account to a month of made-up data: three accounts, seven
-- categories, about 35 transactions dated in the last 30 days, five budgets and a
-- monthly phone bill. Run it again whenever you like (for example before a review
-- or after recording the demo video); each run first removes everything in the
-- reviewer account and then adds the sample data again, with dates moved up to today.
-- It never touches any other account. SMS sender links live on the phone, so the
-- reviewer links a sender in the app (the demo video shows how).

do $seed$
declare
  reviewer_email constant text := 'reviewer@testemail.com';
  uid uuid;
  today date := (now() at time zone 'Asia/Dubai')::date;
  acc_current uuid := gen_random_uuid();
  acc_card uuid := gen_random_uuid();
  acc_savings uuid := gen_random_uuid();
  cat_groceries uuid := gen_random_uuid();
  cat_dining uuid := gen_random_uuid();
  cat_transport uuid := gen_random_uuid();
  cat_bills uuid := gen_random_uuid();
  cat_shopping uuid := gen_random_uuid();
  cat_fun uuid := gen_random_uuid();
  cat_salary uuid := gen_random_uuid();
  budget_month text;
begin
  select u.id into uid from auth.users u where lower(u.email) = reviewer_email;
  if uid is null then
    raise exception 'No user called % yet. Create it first in Authentication > Users, then run this again.', reviewer_email;
  end if;

  if exists (select 1 from public.qadr_household_members m where m.user_id = uid) then
    raise exception 'The reviewer account is in a household. Leave the household in the app first, so this reset cannot touch shared data.';
  end if;

  -- Start from an empty account. Children first, so the in-use guards stay happy.
  delete from public.qadr_captured_alerts where user_id = uid;
  delete from public.qadr_goal_contributions where user_id = uid;
  delete from public.qadr_goals where user_id = uid;
  delete from public.qadr_loan_payoff_plans where user_id = uid;
  delete from public.qadr_net_worth_account_inclusions where user_id = uid;
  delete from public.qadr_net_worth_items where user_id = uid;
  delete from public.qadr_ml_examples where user_id = uid;
  delete from public.qadr_rules where user_id = uid;
  delete from public.qadr_recurring_occurrences where user_id = uid;
  delete from public.qadr_recurring where user_id = uid;
  delete from public.qadr_transactions where user_id = uid;
  delete from public.qadr_budgets where user_id = uid;
  delete from public.qadr_categories where user_id = uid;
  delete from public.qadr_capture_tokens where user_id = uid;
  delete from public.qadr_accounts where user_id = uid;

  -- Skip the guided tour so the app opens straight on Home.
  insert into public.qadr_user_settings (user_id, reporting_currency, display_name, onboarding)
  values (uid, 'AED', 'Reviewer', jsonb_build_object(
    'version', 1,
    'status', 'completed',
    'current_step', null,
    'completed_chapters', jsonb_build_array('basics', 'accounts', 'categories-budgets', 'getting-transactions',
      'everyday-screens', 'planning', 'privacy-safety', 'finish'),
    'dismissed_tips', jsonb_build_array('existing_user_tour_banner', 'pause_chip_dismissed'),
    'updated_at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
  on conflict (user_id) do update set
    reporting_currency = excluded.reporting_currency,
    display_name = excluded.display_name,
    onboarding = excluded.onboarding;

  -- Amounts are in fils (AED 1.00 = 100).
  insert into public.qadr_accounts
    (id, user_id, name, type, opening_balance, opening_date, color, emoji, currency,
     credit_limit, statement_day, payment_due_day, sort_order)
  values
    (acc_current, uid, 'Everyday account', 'current', 845000, today - 45, '#1d5b48', '🏦', 'AED',
     null, null, null, 1),
    (acc_card, uid, 'Rewards credit card', 'credit_card', -62000, today - 45, '#696198', '💳', 'AED',
     2000000, 20, 10, 2),
    (acc_savings, uid, 'Savings', 'savings', 2400000, today - 45, '#b08448', '🌱', 'AED',
     null, null, null, 3);

  insert into public.qadr_categories (id, user_id, name, description, color, emoji, sort_order) values
    (cat_groceries, uid, 'Groceries', 'Supermarkets and the weekly shop', '#6c9b77', '🛒', 1),
    (cat_dining, uid, 'Food & dining', 'Cafés, restaurants and delivery', '#c79857', '🍽️', 2),
    (cat_transport, uid, 'Transport', 'Fuel, taxis, Salik and Metro', '#768db1', '🚕', 3),
    (cat_bills, uid, 'Bills & utilities', 'Electricity, water, phone and internet', '#9e8aba', '💡', 4),
    (cat_shopping, uid, 'Shopping', 'Clothes, home and personal purchases', '#b68aa0', '🛍️', 5),
    (cat_fun, uid, 'Entertainment', 'Cinema, streaming and days out', '#c06c4c', '🎬', 6),
    (cat_salary, uid, 'Salary', 'Monthly pay', '#1d5b48', '💼', 7);

  -- Every transaction is made up. Day 0 is today, day 29 is four weeks ago.
  insert into public.qadr_transactions (user_id, type, amount, account_id, to_account_id, category_id, date, payee, notes)
  select uid, t.kind, t.amount,
         case t.acc when 'current' then acc_current when 'card' then acc_card else acc_savings end,
         case t.to_acc when 'card' then acc_card when 'savings' then acc_savings end,
         case t.cat
           when 'groceries' then cat_groceries when 'dining' then cat_dining
           when 'transport' then cat_transport when 'bills' then cat_bills
           when 'shopping' then cat_shopping when 'fun' then cat_fun
           when 'salary' then cat_salary end,
         today - t.days_ago, t.payee, ''
  from (values
    (28, 'income',   1850000, 'current', null,      'salary',    'Salary · Sample Trading LLC'),
    (28, 'transfer',  300000, 'current', 'savings', null,        'Monthly saving'),
    (27, 'expense',    31540, 'current', null,      'bills',     'DEWA electricity & water'),
    (27, 'expense',    24375, 'card',    null,      'groceries', 'Al Noor Supermarket'),
    (26, 'expense',     3800, 'card',    null,      'dining',    'Desert Bean Café'),
    (25, 'expense',    15000, 'current', null,      'transport', 'Nol card top-up'),
    (24, 'expense',    18650, 'card',    null,      'transport', 'Fuel station · Al Barsha'),
    (23, 'expense',     6400, 'card',    null,      'dining',    'Shawarma Corner'),
    (22, 'expense',    19900, 'card',    null,      'bills',     'Mobile plan'),
    (21, 'expense',    16820, 'card',    null,      'groceries', 'Fresh Fields Market'),
    (20, 'expense',    12900, 'card',    null,      'shopping',  'Book Nook'),
    (19, 'expense',     8000, 'current', null,      'transport', 'Salik top-up'),
    (18, 'expense',     9500, 'card',    null,      'fun',       'City Cinema'),
    (17, 'expense',     4150, 'card',    null,      'dining',    'Desert Bean Café'),
    (16, 'expense',    28940, 'card',    null,      'groceries', 'Al Noor Supermarket'),
    (15, 'transfer',  150000, 'current', 'card',    null,        'Credit card payment'),
    (14, 'expense',    34900, 'card',    null,      'shopping',  'Marina Home Store'),
    (13, 'expense',    11800, 'card',    null,      'dining',    'Spice Route Restaurant'),
    (12, 'expense',     2600, 'card',    null,      'transport', 'Careem ride'),
    (11, 'expense',    17460, 'card',    null,      'transport', 'Fuel station · Al Barsha'),
    (10, 'expense',    21230, 'card',    null,      'groceries', 'Fresh Fields Market'),
    ( 9, 'expense',     3990, 'card',    null,      'fun',       'Streaming subscription'),
    ( 8, 'expense',     5250, 'card',    null,      'dining',    'Lunch delivery'),
    ( 7, 'expense',    38900, 'current', null,      'bills',     'Home internet'),
    ( 6, 'expense',    26710, 'card',    null,      'groceries', 'Al Noor Supermarket'),
    ( 5, 'expense',     3800, 'card',    null,      'dining',    'Desert Bean Café'),
    ( 5, 'expense',    15990, 'card',    null,      'shopping',  'Sports Corner'),
    ( 4, 'expense',     2850, 'card',    null,      'transport', 'Careem ride'),
    ( 3, 'expense',    12000, 'card',    null,      'fun',       'Bowling night'),
    ( 3, 'expense',     8320, 'card',    null,      'groceries', 'Corner grocery'),
    ( 2, 'expense',     7600, 'card',    null,      'dining',    'Spice Route Restaurant'),
    ( 1, 'expense',    16900, 'card',    null,      'transport', 'Fuel station · Al Barsha'),
    ( 1, 'income',      7500, 'current', null,      null,        'Refund · Marina Home Store'),
    ( 0, 'expense',     4200, 'card',    null,      'dining',    'Desert Bean Café')
  ) as t(days_ago, kind, amount, acc, to_acc, cat, payee);

  budget_month := to_char(today - interval '1 month', 'YYYY-MM');
  insert into public.qadr_budgets (user_id, category_id, amount, start_month, sort_order) values
    (uid, cat_groceries, 180000, budget_month, 1),
    (uid, cat_dining, 90000, budget_month, 2),
    (uid, cat_transport, 70000, budget_month, 3),
    (uid, cat_bills, 120000, budget_month, 4),
    (uid, cat_shopping, 80000, budget_month, 5);

  insert into public.qadr_recurring (user_id, name, type, amount, account_id, category_id, frequency, start_date, status, currency)
  values (uid, 'Mobile plan', 'expense', 19900, acc_card, cat_bills, 'monthly', today - 22, 'active', 'AED');

  raise notice 'Reviewer account % now has the sample data.', reviewer_email;
end
$seed$;
