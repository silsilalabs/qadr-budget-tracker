-- Fix 13: a household activity feed, and the data for push notifications.
--
-- qadr_household_activity keeps one row per thing that happened in a
-- household: an expense shared, a settle-up, someone joining or leaving, a
-- role change. Members can read their household's rows; nobody writes them
-- directly, only these triggers. Each row only carries what members can
-- already see (payee, amount, currency, date, who, roles).
--
-- Push: the household-activity-push edge function sends each new row to the
-- other members' subscribed browsers. It is called by a Database Webhook on
-- INSERT into this table (set up in the Supabase dashboard; see
-- docs/household-activity.md). A member turns these pushes off with
-- qadr_notification_prefs.channels.household = false. Safe to re-run.
begin;

create table if not exists public.qadr_household_activity (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.qadr_households(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in
    ('expense_shared', 'settled', 'member_joined', 'member_left', 'member_removed', 'role_changed')),
  subject_id uuid,
  details jsonb not null default '{}'::jsonb,
  created timestamptz not null default now()
);
create index if not exists qadr_household_activity_household_idx
  on public.qadr_household_activity (household_id, created desc);

alter table public.qadr_household_activity enable row level security;
drop policy if exists "ha_select" on public.qadr_household_activity;
create policy "ha_select" on public.qadr_household_activity for select to authenticated
  using (public.qadr_is_household_member(household_id));
revoke all on public.qadr_household_activity from anon, authenticated;
grant select on public.qadr_household_activity to authenticated;
grant all on public.qadr_household_activity to service_role;

create or replace function public.qadr_household_log(
  hid uuid, who uuid, what text, subject uuid, info jsonb)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  -- A household being deleted takes its activity with it; log nothing for it.
  if not exists (select 1 from public.qadr_households h where h.id = hid) then return; end if;
  -- A login being deleted (qadr_delete_account) is gone before its membership
  -- rows cascade, though auth.uid() still names it: log those with no actor.
  if who is not null and not exists (select 1 from auth.users u where u.id = who) then who := null; end if;
  insert into public.qadr_household_activity (household_id, actor_id, kind, subject_id, details)
  values (hid, who, what, subject, coalesce(info, '{}'::jsonb));
end $function$;

create or replace function public.qadr_household_activity_from_expense()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status is distinct from 'open'
       or old.household_id is distinct from new.household_id) then
    perform public.qadr_household_log(new.household_id, coalesce(new.paid_by, auth.uid()), 'expense_shared', new.id,
      jsonb_build_object('payee', new.payee, 'amount', new.amount, 'currency', new.currency, 'date', new.date));
  end if;
  return null;
end $function$;

create or replace function public.qadr_household_activity_from_settlement()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  perform public.qadr_household_log(new.household_id, coalesce(new.created_by, auth.uid()), 'settled', new.id,
    jsonb_build_object('from_user', new.from_user, 'to_user', new.to_user,
                       'amount', new.amount, 'currency', new.currency, 'date', new.date));
  return null;
end $function$;

create or replace function public.qadr_household_activity_from_member()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if tg_op = 'DELETE' then
    if old.status = 'active' and old.user_id is not null then
      perform public.qadr_household_log(old.household_id, auth.uid(),
        case when auth.uid() is not distinct from old.user_id then 'member_left' else 'member_removed' end,
        old.user_id, jsonb_build_object('user_id', old.user_id, 'role', old.role));
    end if;
    return null;
  end if;
  if new.status = 'active' and old.status is distinct from 'active' and new.user_id is not null then
    perform public.qadr_household_log(new.household_id, new.user_id, 'member_joined', new.user_id,
      jsonb_build_object('user_id', new.user_id, 'role', new.role));
  elsif new.status = 'active' and old.status = 'active' and new.role is distinct from old.role then
    perform public.qadr_household_log(new.household_id, auth.uid(), 'role_changed', new.user_id,
      jsonb_build_object('user_id', new.user_id, 'from', old.role, 'to', new.role));
  end if;
  return null;
end $function$;

drop trigger if exists qadr_household_activity_expense on public.qadr_household_expenses;
create trigger qadr_household_activity_expense
  after insert or update of status, household_id on public.qadr_household_expenses
  for each row execute function public.qadr_household_activity_from_expense();
drop trigger if exists qadr_household_activity_settlement on public.qadr_household_settlements;
create trigger qadr_household_activity_settlement
  after insert on public.qadr_household_settlements
  for each row execute function public.qadr_household_activity_from_settlement();
drop trigger if exists qadr_household_activity_member on public.qadr_household_members;
create trigger qadr_household_activity_member
  after update of status, role or delete on public.qadr_household_members
  for each row execute function public.qadr_household_activity_from_member();

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_household_log', 'qadr_household_activity_from_expense',
                               'qadr_household_activity_from_settlement', 'qadr_household_activity_from_member') loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

commit;
