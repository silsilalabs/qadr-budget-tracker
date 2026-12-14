-- Goal funding plans: a goal can earmark one of the user's recurring transfers.
-- Planning only. Nothing here moves money or records a contribution; the app
-- shows the planned amount next to the goal and the user still confirms each
-- occurrence and records contributions explicitly.
--
-- Rollback (after rolling back the UI):
--   drop trigger if exists qadr_goal_funding_guard on public.qadr_goals;
--   drop function if exists public.qadr_goal_funding_guard();
--   drop index if exists public.qadr_goals_recurring_schedule_id_idx;
--   alter table public.qadr_goals drop column if exists recurring_schedule_id;
begin;

alter table public.qadr_goals
  add column if not exists recurring_schedule_id uuid null
    references public.qadr_recurring(id) on delete set null;

create index if not exists qadr_goals_recurring_schedule_id_idx
  on public.qadr_goals (recurring_schedule_id)
  where recurring_schedule_id is not null;

create or replace function public.qadr_goal_funding_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if new.recurring_schedule_id is not null and not exists (
    select 1 from public.qadr_recurring r
    where r.id = new.recurring_schedule_id and r.user_id = new.user_id and r.type = 'transfer'
  ) then
    raise exception 'A goal can only be funded by your own recurring transfer.' using errcode = '23514';
  end if;
  return new;
end $function$;

drop trigger if exists qadr_goal_funding_guard on public.qadr_goals;
create trigger qadr_goal_funding_guard
  before insert or update of recurring_schedule_id, user_id on public.qadr_goals
  for each row execute function public.qadr_goal_funding_guard();

revoke execute on function public.qadr_goal_funding_guard() from public, anon, authenticated;

-- Same table privileges as 20261216000100_audit_security_hardening.sql.
revoke all on table public.qadr_goals from anon;
revoke truncate, trigger, references on table public.qadr_goals from authenticated;

commit;
