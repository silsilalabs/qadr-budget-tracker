-- Classifies the existing account, not a separate net-worth record.
-- Existing account RLS protects this column just like other account metadata.
-- Apply before deploying the UI. To roll back the column, first roll back the
-- UI and export any classifications that need to be kept; dropping the column
-- does not modify balances, transactions or other references.
begin;

alter table public.qadr_accounts
  add column if not exists is_loan boolean not null default false;

commit;
