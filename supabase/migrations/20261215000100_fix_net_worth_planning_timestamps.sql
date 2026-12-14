-- The two planning tables use created_at/updated_at, but were wired to
-- qadr_touch(), which writes created/updated on legacy tables. Repair only
-- these two triggers; keep all rows, RLS, privileges and validation guards.
begin;
set local lock_timeout = '10s';

create or replace function public.qadr_touch_net_worth_planning()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.created_at := old.created_at;
  else
    new.created_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke execute on function public.qadr_touch_net_worth_planning()
  from public, anon, authenticated, service_role;

drop trigger if exists qadr_touch on public.qadr_net_worth_account_inclusions;
create trigger qadr_touch
  before insert or update on public.qadr_net_worth_account_inclusions
  for each row execute function public.qadr_touch_net_worth_planning();

drop trigger if exists qadr_touch on public.qadr_loan_payoff_plans;
create trigger qadr_touch
  before insert or update on public.qadr_loan_payoff_plans
  for each row execute function public.qadr_touch_net_worth_planning();

commit;
