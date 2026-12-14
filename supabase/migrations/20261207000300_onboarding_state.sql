-- Per-user onboarding walkthrough state stored as nullable jsonb on qadr_user_settings.
-- Safe, idempotent migration; inherits existing owner RLS policies on public.qadr_user_settings.

begin;

alter table public.qadr_user_settings
  add column if not exists onboarding jsonb;

commit;
