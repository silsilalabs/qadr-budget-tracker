-- Manual ordering: drag to reorder accounts, categories, budgets and
-- transactions (within a day). One nullable number per row; NULL keeps the
-- natural order (creation order, or chronological for transactions) after
-- the rows that have a number. The app writes midpoints between neighbours,
-- so it is a double. Safe and idempotent; inherits the existing RLS policies.

begin;

alter table public.qadr_accounts
  add column if not exists sort_order double precision;
alter table public.qadr_categories
  add column if not exists sort_order double precision;
alter table public.qadr_budgets
  add column if not exists sort_order double precision;
alter table public.qadr_transactions
  add column if not exists sort_order double precision;

commit;
