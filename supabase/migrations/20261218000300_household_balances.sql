-- Household fix: balances worked out on the server, in the household's currency.
--
-- Balances used to be computed only in the browser, from every shared expense
-- and settle-up, and kept apart by currency. qadr_household_balances(household)
-- returns one answer that the web app, Android and reports can share:
--
-- * per person and currency, what they're owed (positive) or owe (negative):
--   split mode from each expense's saved parts, reimburse mode from what they
--   paid minus what the household paid them back;
-- * each person's total in the household currency, converted with the latest
--   stored rate in qadr_fx_rates (direct, inverse, or the fixed Gulf pegs);
--   currencies with no rate are listed under "missing" and left out of the total;
-- * split mode: the fewest payments, in the household currency, that clear it.
--
-- Former members stay in the result while they have a balance. Members only.
-- Requires 20261218000100_household_expense_shares.sql. Safe to re-run.

begin;

-- Minor-unit exponent (ISO 4217 table A.1): 0, 2 or 3.
create or replace function public.qadr_currency_exponent(code text)
 returns int language sql immutable set search_path to ''
as $function$
  select case
    when upper(code) in ('BIF','CLP','DJF','GNF','ISK','JPY','KMF','KRW','PYG','RWF','UGX','UYI','VND','VUV','XAF','XOF','XPF') then 0
    when upper(code) in ('BHD','IQD','JOD','KWD','LYD','OMR','TND') then 3
    else 2 end
$function$;

-- Latest stored rate (major units of quote per major unit of base) on or before
-- the day, or null.
create or replace function public.qadr_fx_latest(base text, quote text, on_day date default current_date)
 returns numeric language sql stable set search_path to ''
as $function$
  select case when upper(base) = upper(quote) then 1::numeric else coalesce(
    (select r.rate from public.qadr_fx_rates r
      where r.base = upper($1) and r.quote = upper($2) and r.rate_date <= $3
      order by r.rate_date desc limit 1),
    (select 1 / r.rate from public.qadr_fx_rates r
      where r.base = upper($2) and r.quote = upper($1) and r.rate_date <= $3
      order by r.rate_date desc limit 1),
    -- Fixed pegs (AED per unit), as in the app's currencyData.ts.
    (with peg(code, aed) as (values ('AED', 1::numeric), ('USD', 3.6725), ('SAR', 3.6725 / 3.75),
                                    ('QAR', 3.6725 / 3.64), ('BHD', 3.6725 / 0.376), ('OMR', 3.6725 / 0.3845))
     select f.aed / t.aed from peg f, peg t where f.code = upper($1) and t.code = upper($2))
  ) end
$function$;

-- The calculation itself, with no access check: server functions (leaving,
-- removing a member) call it. Clients call qadr_household_balances below.
create or replace function public.qadr_household_balances_internal(p_household_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare h public.qadr_households; nets jsonb; people jsonb; debts jsonb := '[]'::jsonb;
  uids uuid[]; amts numeric[]; d int; c int; pay numeric; i int;
begin
  select * into h from public.qadr_households x where x.id = p_household_id;
  if not found then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;

  -- Per person and currency: positive is owed to them, negative is owed by them.
  with deltas as (
    select e.paid_by as user_id, e.currency, e.amount::numeric as delta
      from public.qadr_household_expenses e
     where e.household_id = h.id and e.status = 'open' and e.paid_by is not null
    union all
    select s.user_id, e.currency, -s.amount
      from public.qadr_household_expense_shares s
      join public.qadr_household_expenses e on e.id = s.expense_id
     where h.settle_mode = 'split' and e.household_id = h.id and e.status = 'open' and s.user_id is not null
    union all
    select st.from_user, st.currency, st.amount
      from public.qadr_household_settlements st
     where h.settle_mode = 'split' and st.household_id = h.id and st.from_user is not null and st.to_user is not null
    union all
    select st.to_user, st.currency, -st.amount
      from public.qadr_household_settlements st
     where st.household_id = h.id and st.to_user is not null
       and ((h.settle_mode = 'split' and st.from_user is not null)
            or (h.settle_mode <> 'split' and st.from_user is null))
  ), summed as (
    select user_id, currency, sum(delta) as net from deltas group by user_id, currency having sum(delta) <> 0
  )
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'currency', currency, 'net', net)), '[]'::jsonb)
    into nets from summed;

  with n as (
    select x.user_id, x.currency, x.net, public.qadr_fx_latest(x.currency, h.currency) as rate
      from jsonb_to_recordset(nets) as x(user_id uuid, currency text, net numeric)
  ), p as (
    select n.user_id,
           coalesce(sum(round(n.net / power(10, public.qadr_currency_exponent(n.currency)) * n.rate
                              * power(10, public.qadr_currency_exponent(h.currency))))
                      filter (where n.rate is not null), 0) as total,
           coalesce(array_agg(n.currency order by n.currency) filter (where n.rate is null), '{}') as missing,
           jsonb_object_agg(n.currency, n.net::bigint) as by_currency
      from n group by n.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', p.user_id,
           'active', exists (select 1 from public.qadr_household_members m
                              where m.household_id = h.id and m.user_id = p.user_id and m.status = 'active'),
           'total', p.total::bigint,
           'missing', to_jsonb(p.missing),
           'by_currency', p.by_currency)
           order by p.total desc, p.user_id), '[]'::jsonb)
    into people from p;

  -- Split mode: the fewest payments that clear the converted totals.
  if h.settle_mode = 'split' then
    select array_agg((x->>'user_id')::uuid order by (x->>'total')::numeric, x->>'user_id'),
           array_agg((x->>'total')::numeric order by (x->>'total')::numeric, x->>'user_id')
      into uids, amts
      from jsonb_array_elements(people) x where (x->>'total')::numeric <> 0;
    loop
      d := null; c := null;
      for i in 1 .. coalesce(cardinality(amts), 0) loop
        if amts[i] <= -1 and (d is null or amts[i] < amts[d]) then d := i; end if;
        if amts[i] >= 1 and (c is null or amts[i] > amts[c]) then c := i; end if;
      end loop;
      exit when d is null or c is null;
      pay := least(-amts[d], amts[c]);
      debts := debts || jsonb_build_object('from', uids[d], 'to', uids[c],
                                           'amount', round(pay)::bigint, 'currency', h.currency);
      amts[d] := amts[d] + pay;
      amts[c] := amts[c] - pay;
    end loop;
  end if;

  return jsonb_build_object('household_id', h.id, 'currency', h.currency, 'mode', h.settle_mode,
                            'people', people, 'debts', debts);
end $function$;

create or replace function public.qadr_household_balances(p_household_id uuid)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household not found.' using errcode = 'P0002'; end if;
  return public.qadr_household_balances_internal(p_household_id);
end $function$;

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p
           where p.pronamespace = 'public'::regnamespace
             and p.proname in ('qadr_currency_exponent', 'qadr_fx_latest', 'qadr_household_balances',
                               'qadr_household_balances_internal') loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname = 'qadr_household_balances' then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;

commit;
