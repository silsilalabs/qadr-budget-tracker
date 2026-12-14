-- Import history. One row per CSV/PDF/SMS/captured-alert import with its
-- counts and, for each transaction the import created, a fingerprint of the
-- row at import time (fingerprints: {transaction_id: hash}). The app's guarded
-- undo only offers to delete rows listed here whose current fingerprint still
-- matches and that nothing links to; the delete itself still goes through the
-- tx_delete policy. Batches are private to the user who ran the import.
begin;

create table if not exists public.qadr_import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source text not null check (source in ('csv', 'pdf', 'sms', 'capture')),
  imported_at timestamptz not null default now(),
  included integer not null default 0 check (included between 0 and 100000),
  excluded integer not null default 0 check (excluded between 0 and 100000),
  duplicates integer not null default 0 check (duplicates between 0 and 100000),
  fingerprints jsonb not null default '{}'::jsonb
    check (jsonb_typeof(fingerprints) = 'object' and pg_column_size(fingerprints) <= 2000000),
  created timestamptz not null default now()
);
create index if not exists qadr_import_batches_user_idx
  on public.qadr_import_batches (user_id, imported_at desc);

alter table public.qadr_import_batches enable row level security;
drop policy if exists "import_batches_select" on public.qadr_import_batches;
drop policy if exists "import_batches_insert" on public.qadr_import_batches;
drop policy if exists "import_batches_update" on public.qadr_import_batches;
drop policy if exists "import_batches_delete" on public.qadr_import_batches;
create policy "import_batches_select" on public.qadr_import_batches for select to authenticated
  using (user_id = (select auth.uid()));
create policy "import_batches_insert" on public.qadr_import_batches for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "import_batches_update" on public.qadr_import_batches for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "import_batches_delete" on public.qadr_import_batches for delete to authenticated
  using (user_id = (select auth.uid()));

-- Same table privileges as 20261216000100: nothing for anon, and no TRUNCATE,
-- TRIGGER or REFERENCES for authenticated.
revoke all on table public.qadr_import_batches from public, anon, authenticated;
grant select, insert, update, delete on table public.qadr_import_batches to authenticated;
grant all on table public.qadr_import_batches to service_role;

commit;
