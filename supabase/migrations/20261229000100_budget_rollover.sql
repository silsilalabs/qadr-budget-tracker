-- Budget rollover: an opt-in switch per budget that carries what is left of
-- each month's limit (or the amount overspent) into the next month. Off for
-- every existing budget, so nothing changes until someone turns it on. The
-- app works out the carried amounts; the database only stores the switch.
-- Safe to run more than once; inherits the existing RLS policies.

begin;

alter table public.qadr_budgets
  add column if not exists rollover boolean not null default false;

commit;

-- Ask the API to see the new column straight away.
notify pgrst, 'reload schema';
