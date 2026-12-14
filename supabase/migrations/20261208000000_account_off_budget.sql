-- Per-account On budget / Off budget switch (like Actual Budget's tracking accounts).
-- Off-budget accounts keep their balance and history but the app leaves them out
-- of net worth, income/expense totals, spending, budgets and reports.
-- Safe, idempotent migration; existing accounts stay on budget. Inherits the
-- existing owner/household RLS policies on public.qadr_accounts.

begin;

alter table public.qadr_accounts
  add column if not exists off_budget boolean not null default false;

commit;
