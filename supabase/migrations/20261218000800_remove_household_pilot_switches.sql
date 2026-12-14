-- Fix 11: remove the household workspace pilot switches. Every household has
-- been enrolled automatically since 20261214000000, so the global rollout
-- row and the per-household allowlist only add a second place where access
-- can silently differ from membership. Access to household-owned categories,
-- budgets and expense assignment now follows membership and role alone.
--
-- The helper names stay, because a dozen functions call them; they now only
-- check that the household exists. The private assignment context table is
-- not pilot gating (it lets one definer RPC make one exact update past the
-- category-link guard) and stays. Safe to re-run.
begin;

create or replace function public.qadr_owned_household_enabled(p_household_id uuid, p_feature text)
returns boolean language sql stable security definer set search_path to ''
as $$
  select p_feature in ('categories', 'expense_assignment', 'budgets')
    and exists (select 1 from public.qadr_households h where h.id = p_household_id);
$$;

-- Writers still lock the household row (key share only, so renames and
-- settings changes carry on) so it cannot be deleted under a validated write.
create or replace function public.qadr_lock_owned_household_enabled(p_household_id uuid, p_feature text)
returns boolean language plpgsql security definer set search_path to ''
as $$
begin
  if p_feature not in ('categories', 'expense_assignment', 'budgets') then
    return false;
  end if;
  perform 1 from public.qadr_households h where h.id = p_household_id for key share;
  return found;
end;
$$;
revoke execute on function public.qadr_owned_household_enabled(uuid, text),
  public.qadr_lock_owned_household_enabled(uuid, text)
  from public, anon, authenticated, service_role;

drop trigger if exists qadr_households_auto_enroll_workspace on public.qadr_households;
drop function if exists public.qadr_auto_enroll_household_workspace();
drop table if exists public.qadr_owned_household_allowlist;
drop table if exists public.qadr_owned_category_rollout;

commit;
