-- Enable household workspaces (owned categories, owned budgets, household
-- expense assignment, and personal-card household attribution) for all
-- existing households and automatically enroll every newly created household.
-- Global emergency switches (qadr_owned_category_rollout) and per-household
-- opt-out (qadr_owned_household_allowlist) remain intact for operators.
begin;

alter table public.qadr_owned_category_rollout
  add column if not exists auto_enroll_households boolean not null default true;

update public.qadr_owned_category_rollout
set
  enabled = true,
  expense_assignment_enabled = true,
  budget_enabled = true,
  auto_enroll_households = true
where singleton;

insert into public.qadr_owned_household_allowlist (
  household_id,
  verified_clients_at,
  verified_backups_at,
  expense_assignment_allowed,
  budgets_allowed
)
select id, now(), now(), true, true
from public.qadr_households
on conflict (household_id) do update set
  verified_clients_at = excluded.verified_clients_at,
  verified_backups_at = excluded.verified_backups_at,
  expense_assignment_allowed = true,
  budgets_allowed = true;

create or replace function public.qadr_auto_enroll_household_workspace()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if exists (
    select 1 from public.qadr_owned_category_rollout r
    where r.singleton and r.auto_enroll_households
  ) then
    insert into public.qadr_owned_household_allowlist (
      household_id,
      verified_clients_at,
      verified_backups_at,
      expense_assignment_allowed,
      budgets_allowed
    ) values (
      new.id,
      now(),
      now(),
      true,
      true
    )
    on conflict (household_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.qadr_auto_enroll_household_workspace()
  from public, anon, authenticated, service_role;

drop trigger if exists qadr_households_auto_enroll_workspace on public.qadr_households;
create trigger qadr_households_auto_enroll_workspace
  after insert on public.qadr_households
  for each row
  execute function public.qadr_auto_enroll_household_workspace();

commit;
