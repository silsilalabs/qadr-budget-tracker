-- Fixes found in review of the production baseline. All three bugs exist on
-- the homelab too; this migration fixes them for the cloud project.

-- 1. qadr_child_guard: PL/pgSQL resolves every NEW.<field> in a condition
--    before evaluating it, so `tg_table_name = 'x' and new.goal_id ...` raised
--    "record new has no field" on the other table. That broke goal
--    contributions and net-worth snapshots. Check the table name first.
CREATE OR REPLACE FUNCTION public.qadr_child_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'qadr_goal_contributions' then
    if not exists (select 1 from public.qadr_goals g where g.id = new.goal_id and g.user_id = new.user_id) then
      raise exception 'Goal must belong to the same user' using errcode = '23514';
    end if;
  elsif tg_table_name = 'qadr_net_worth_snapshots' then
    if not exists (select 1 from public.qadr_net_worth_items i where i.id = new.item_id and i.user_id = new.user_id) then
      raise exception 'Item must belong to the same user' using errcode = '23514';
    end if;
  end if;
  return new;
end $function$;

-- 2. Capture token settings: the app updates `enabled` and
--    `default_account_id` directly (RLS own_update), but authenticated had no
--    UPDATE privilege. Grant only those two columns, so token_hash stays
--    writable only through qadr_rotate_capture_token().
grant update (enabled, default_account_id) on public.qadr_capture_tokens to authenticated;

-- 3. qadr_insert_transaction dropped the multi-currency fields, so imported
--    alerts and goal contributions lost fx_status/fx_source/fx_rate_date and
--    the receiving amount of cross-currency transfers.
CREATE OR REPLACE FUNCTION public.qadr_insert_transaction(uid uuid, v jsonb)
 RETURNS public.qadr_transactions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.qadr_transactions;
begin
  if v is null or jsonb_typeof(v) <> 'object' then raise exception 'Invalid transaction.' using errcode = '22023'; end if;
  insert into public.qadr_transactions (id, user_id, type, amount, account_id, to_account_id, category_id, date,
      payee, notes, tags, splits, original_amount, original_currency, fx_rate,
      fx_status, fx_source, fx_rate_date, to_amount)
  values (coalesce(nullif(v->>'id','')::uuid, gen_random_uuid()), uid, v->>'type', (v->>'amount')::bigint,
      nullif(v->>'account_id','')::uuid, nullif(v->>'to_account_id','')::uuid, nullif(v->>'category_id','')::uuid,
      coalesce(nullif(v->>'date','')::date, current_date), coalesce(v->>'payee',''), coalesce(v->>'notes',''),
      coalesce(v->'tags','[]'::jsonb), coalesce(v->'splits','[]'::jsonb),
      nullif(v->>'original_amount','')::numeric, nullif(nullif(v->>'original_currency',''),'AED'), nullif(v->>'fx_rate','')::numeric,
      coalesce(nullif(v->>'fx_status',''), 'exact'), nullif(v->>'fx_source',''),
      nullif(v->>'fx_rate_date','')::date, nullif(v->>'to_amount','')::bigint)
  returning * into r;
  return r;
end $function$;
