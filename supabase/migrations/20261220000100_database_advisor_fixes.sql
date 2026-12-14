-- Fixes for the Supabase database advisor (security and performance).
--
-- 1. Six policies called auth.uid() once per row. They now call
--    (select auth.uid()), which Postgres evaluates once per query.
-- 2. Every foreign key gets a covering index, so deletes of the rows they
--    point at (accounts, categories, households, users) don't scan the
--    referencing table.
--
-- No function grants change. The definer functions the advisor lists are the
-- app's RPCs and the household/account checks that RLS policies call. Each one
-- checks the caller's ownership or household role itself, and policies need
-- their checks to stay executable by authenticated.
--
-- Safe to re-run.

begin;

-- 1. Policies: evaluate auth.uid() once per query -----------------------------------

alter policy "qadr_encrypted_sms_clusters_owner_all" on public.qadr_encrypted_sms_clusters
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "qadr_learned_templates_owner_all" on public.qadr_learned_templates
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "user_settings_select_own" on public.qadr_user_settings
  using (user_id = (select auth.uid()));
alter policy "user_settings_insert_own" on public.qadr_user_settings
  with check (user_id = (select auth.uid()));
alter policy "user_settings_update_own" on public.qadr_user_settings
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "user_settings_delete_own" on public.qadr_user_settings
  using (user_id = (select auth.uid()));

-- 2. Covering indexes for foreign keys ----------------------------------------------

create index if not exists qadr_capture_tokens_default_account_id_idx on public.qadr_capture_tokens (default_account_id);
create index if not exists qadr_captured_alerts_account_id_idx on public.qadr_captured_alerts (account_id);
create index if not exists qadr_captured_alerts_suggested_category_id_idx on public.qadr_captured_alerts (suggested_category_id);
create index if not exists qadr_captured_alerts_transaction_id_idx on public.qadr_captured_alerts (transaction_id);
create index if not exists qadr_categories_share_household_id_idx on public.qadr_categories (share_household_id);
create index if not exists qadr_goal_contributions_transaction_id_idx on public.qadr_goal_contributions (transaction_id);
create index if not exists qadr_goals_account_id_idx on public.qadr_goals (account_id);
create index if not exists qadr_household_activity_actor_id_idx on public.qadr_household_activity (actor_id);
create index if not exists qadr_household_delete_requests_user_id_idx on public.qadr_household_delete_requests (user_id);
create index if not exists qadr_household_departures_user_id_idx on public.qadr_household_departures (user_id);
create index if not exists qadr_household_expense_shares_user_id_idx on public.qadr_household_expense_shares (user_id);
create index if not exists qadr_household_expenses_category_id_idx on public.qadr_household_expenses (category_id);
create index if not exists qadr_household_expenses_paid_by_idx on public.qadr_household_expenses (paid_by);
create index if not exists qadr_household_members_invited_by_idx on public.qadr_household_members (invited_by);
create index if not exists qadr_household_settlements_created_by_idx on public.qadr_household_settlements (created_by);
create index if not exists qadr_household_settlements_from_user_idx on public.qadr_household_settlements (from_user);
create index if not exists qadr_household_settlements_to_user_idx on public.qadr_household_settlements (to_user);
create index if not exists qadr_household_settlements_transaction_id_idx on public.qadr_household_settlements (transaction_id);
create index if not exists qadr_households_owner_id_idx on public.qadr_households (owner_id);
create index if not exists qadr_households_user_id_idx on public.qadr_households (user_id);
create index if not exists qadr_loan_payoff_plans_account_id_idx on public.qadr_loan_payoff_plans (account_id);
create index if not exists qadr_loan_payoff_plans_payment_source_account_id_idx on public.qadr_loan_payoff_plans (payment_source_account_id);
create index if not exists qadr_loan_payoff_plans_recurring_schedule_id_idx on public.qadr_loan_payoff_plans (recurring_schedule_id);
create index if not exists qadr_ml_examples_category_id_idx on public.qadr_ml_examples (category_id);
create index if not exists qadr_net_worth_account_inclusions_account_id_idx on public.qadr_net_worth_account_inclusions (account_id);
create index if not exists qadr_net_worth_items_linked_account_id_idx on public.qadr_net_worth_items (linked_account_id);
create index if not exists qadr_net_worth_snapshots_user_id_idx on public.qadr_net_worth_snapshots (user_id);
create index if not exists qadr_recurring_account_id_idx on public.qadr_recurring (account_id);
create index if not exists qadr_recurring_category_id_idx on public.qadr_recurring (category_id);
create index if not exists qadr_rules_set_category_id_idx on public.qadr_rules (set_category_id);
create index if not exists qadr_rules_share_household_id_idx on public.qadr_rules (share_household_id);
create index if not exists qadr_transactions_share_household_id_idx on public.qadr_transactions (share_household_id);

commit;
