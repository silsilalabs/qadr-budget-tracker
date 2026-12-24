-- API keys: people can read their own data with a key they make in Settings.
--
-- A person makes named keys and chooses what each may read. The key is shown once; only its
-- SHA-256 hash and a short preview are kept. The `api` Edge Function takes a key, asks
-- qadr_api_open() whose it is, and reads that person's data through the qadr_api_* functions
-- below. It uses the service role, which skips row level security, so each function takes the
-- person's id and limits every query to them. Nothing here can write to anyone's money data.
--
-- Additive only: one new table and new functions.
--
-- Rollback (after rolling back the UI and the api function):
--   drop function if exists public.qadr_api_transactions(uuid, date, date, date, uuid, int),
--     public.qadr_api_net_worth(uuid), public.qadr_api_ledger(uuid, uuid, date, date),
--     public.qadr_api_households(uuid), public.qadr_api_open(text),
--     public.qadr_create_api_key(text, text[], int);
--   drop table if exists public.qadr_api_keys;

begin;

create table public.qadr_api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  key_hash text not null unique,
  key_preview text not null,
  scopes text[] not null check (
    cardinality(scopes) > 0
    and scopes <@ array['days', 'net_worth', 'accounts', 'transactions', 'household']::text[]),
  expires_at timestamptz,
  last_used_at timestamptz,
  -- Requests counted in the current minute, for the rate limit.
  window_start timestamptz not null default now(),
  window_count int not null default 0,
  created_at timestamptz not null default now()
);
create index qadr_api_keys_user_id_idx on public.qadr_api_keys (user_id);

alter table public.qadr_api_keys enable row level security;
create policy "own_select" on public.qadr_api_keys for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own_delete" on public.qadr_api_keys for delete to authenticated
  using (user_id = (select auth.uid()));

-- People can list their keys and turn them off (delete). The hash stays on the server, and
-- new keys only come from qadr_create_api_key().
revoke all on public.qadr_api_keys from public, anon, authenticated;
grant select (id, user_id, name, key_preview, scopes, expires_at, last_used_at, created_at)
  on public.qadr_api_keys to authenticated;
grant delete on public.qadr_api_keys to authenticated;
grant select, insert, update, delete on public.qadr_api_keys to service_role;

create function public.qadr_create_api_key(p_name text, p_scopes text[], p_expires_days int default null)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := public.qadr_uid();
  clean text := btrim(coalesce(p_name, ''));
  tok text;
  r public.qadr_api_keys;
begin
  if char_length(clean) not between 1 and 60 then
    raise exception 'Give the key a name of up to 60 characters.';
  end if;
  if coalesce(cardinality(p_scopes), 0) = 0 or array_position(p_scopes, null) is not null
     or not p_scopes <@ array['days', 'net_worth', 'accounts', 'transactions', 'household']::text[] then
    raise exception 'Choose what the key can read.';
  end if;
  if p_expires_days is not null and p_expires_days not between 1 and 3650 then
    raise exception 'Choose a valid end date.';
  end if;
  -- One at a time per person, so two tabs can't both make the tenth key.
  perform pg_advisory_xact_lock(hashtextextended('qadr_api_keys:' || uid::text, 0));
  if (select count(*) from public.qadr_api_keys k where k.user_id = uid) >= 10 then
    raise exception 'You can have up to 10 keys. Turn one off first.';
  end if;
  tok := 'sfk_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.qadr_api_keys (user_id, name, key_hash, key_preview, scopes, expires_at)
  values (uid, clean, encode(extensions.digest(tok, 'sha256'), 'hex'),
          left(tok, 8) || '…' || right(tok, 4),
          (select array_agg(distinct s order by s) from unnest(p_scopes) s),
          now() + make_interval(days => p_expires_days))
  returning * into r;
  return jsonb_build_object('id', r.id, 'key', tok, 'name', r.name, 'key_preview', r.key_preview,
    'scopes', to_jsonb(r.scopes), 'expires_at', r.expires_at, 'last_used_at', null, 'created_at', r.created_at);
end $function$;

-- Whose key this is, counting the request. 60 requests a minute per key.
create function public.qadr_api_open(p_hash text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare k public.qadr_api_keys;
begin
  select * into k from public.qadr_api_keys where key_hash = p_hash for update;
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  if k.expires_at <= now() then return jsonb_build_object('status', 'expired'); end if;
  if k.window_start > now() - interval '1 minute' then
    if k.window_count >= 60 then return jsonb_build_object('status', 'limited'); end if;
    update public.qadr_api_keys set window_count = window_count + 1, last_used_at = now() where id = k.id;
  else
    update public.qadr_api_keys set window_start = now(), window_count = 1, last_used_at = now() where id = k.id;
  end if;
  return jsonb_build_object('status', 'ok', 'user_id', k.user_id, 'name', k.name,
    'scopes', to_jsonb(k.scopes), 'expires_at', k.expires_at);
end $function$;

create function public.qadr_api_households(p_user uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name) order by h.name, h.id), '[]')
    from public.qadr_households h
   where exists (select 1 from public.qadr_household_members m
                  where m.household_id = h.id and m.user_id = p_user and m.status = 'active');
$function$;

-- What the app's own totals are worked out from: one person's own accounts (p_household null),
-- or the accounts of a household they are in. Without dates, all transactions come, because
-- a past balance can depend on both earlier and later ones. Payees and notes are never here.
-- Null when the person isn't an active member of the household.
create function public.qadr_api_ledger(p_user uuid, p_household uuid, p_from date, p_to date)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
declare acc uuid[];
begin
  if p_household is not null and not exists (
    select 1 from public.qadr_household_members m
     where m.household_id = p_household and m.user_id = p_user and m.status = 'active') then
    return null;
  end if;
  select coalesce(array_agg(a.id), '{}') into acc from public.qadr_accounts a
   where case when p_household is null then a.user_id = p_user and not a.household_owned
              else a.household_id = p_household end;
  return jsonb_build_object(
    'currency', coalesce((select s.reporting_currency from public.qadr_user_settings s where s.user_id = p_user), 'AED'),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', a.id, 'user_id', a.user_id, 'name', a.name, 'type', a.type, 'currency', a.currency,
        'opening_balance', a.opening_balance, 'opening_date', a.opening_date, 'off_budget', a.off_budget,
        'is_loan', a.is_loan, 'household_id', a.household_id, 'household_owned', a.household_owned)
        order by a.name, a.id), '[]')
      from public.qadr_accounts a where a.id = any(acc)),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'household_id', c.household_id, 'household_owned', c.household_owned)), '[]')
      from public.qadr_categories c
     where c.user_id = p_user or exists (
       select 1 from public.qadr_household_members m
        where m.household_id = c.household_id and m.user_id = p_user and m.status = 'active')),
    'transactions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'type', t.type, 'amount', t.amount, 'to_amount', t.to_amount,
        'account_id', t.account_id, 'to_account_id', t.to_account_id, 'category_id', t.category_id,
        'date', t.date, 'fx_status', t.fx_status,
        'splits', (select coalesce(jsonb_agg(jsonb_build_object(
            'category_id', s->'category_id', 'amount', s->'amount')), '[]')
          from jsonb_array_elements(case when jsonb_typeof(t.splits) = 'array' then t.splits else '[]' end) s),
        'share_household_id', t.share_household_id, 'share_amount', t.share_amount)), '[]')
      from public.qadr_transactions t
     where (t.account_id = any(acc) or t.to_account_id = any(acc))
       and (p_from is null or t.date >= p_from) and (p_to is null or t.date <= p_to)),
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'household_id', e.household_id, 'date', e.date, 'amount', e.amount,
        'currency', e.currency, 'category_id', e.category_id, 'status', e.status)), '[]')
      from public.qadr_household_expenses e
     where e.household_id = p_household and e.status = 'open'
       and (p_from is null or e.date >= p_from) and (p_to is null or e.date <= p_to)));
end $function$;

create function public.qadr_api_net_worth(p_user uuid)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  select jsonb_build_object(
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'kind', i.kind, 'category', i.category, 'current_value', i.current_value,
        'as_of_date', i.as_of_date, 'linked_account_id', i.linked_account_id,
        'include_in_net_worth', i.include_in_net_worth)), '[]')
      from public.qadr_net_worth_items i where i.user_id = p_user),
    'snapshots', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'item_id', s.item_id, 'value', s.value, 'date', s.date, 'revision', s.revision)), '[]')
      from public.qadr_net_worth_snapshots s where s.user_id = p_user),
    'inclusions', (select coalesce(jsonb_agg(jsonb_build_object(
        'account_id', n.account_id, 'include_in_net_worth', n.include_in_net_worth)), '[]')
      from public.qadr_net_worth_account_inclusions n where n.user_id = p_user));
$function$;

-- Transactions on the person's own accounts, oldest first, after (p_after_date, p_after_id).
create function public.qadr_api_transactions(
  p_user uuid, p_from date, p_to date, p_after_date date, p_after_id uuid, p_limit int)
 returns jsonb language sql stable security definer set search_path to ''
as $function$
  with own as (
    select a.id, a.currency from public.qadr_accounts a where a.user_id = p_user and not a.household_owned
  ), page as (
    select t.* from public.qadr_transactions t
     where (t.account_id in (select id from own) or t.to_account_id in (select id from own))
       and t.date between p_from and p_to
       and (p_after_id is null or (t.date, t.id) > (p_after_date, p_after_id))
     order by t.date, t.id limit least(greatest(p_limit, 1), 501)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.id, 'date', t.date, 'type', t.type,
      -- Money arriving from someone else's account: its own amount and currency stay private.
      'amount', case when src.id is null then coalesce(t.to_amount, t.amount) else t.amount end,
      'currency', coalesce(src.currency, dst.currency),
      'payee', t.payee,
      'account_id', src.id, 'to_account_id', dst.id,
      'to_amount', case when src.id is not null and dst.id is not null then coalesce(t.to_amount, t.amount) end,
      'to_currency', case when src.id is not null then dst.currency end,
      'category_id', t.category_id,
      'splits', (select coalesce(jsonb_agg(jsonb_build_object(
          'category_id', s->'category_id', 'amount', s->'amount')), '[]')
        from jsonb_array_elements(case when jsonb_typeof(t.splits) = 'array' then t.splits else '[]' end) s),
      'household_amount', case when t.share_household_id is not null then coalesce(t.share_amount, t.amount) else 0 end
    ) order by t.date, t.id), '[]')
    from page t left join own src on src.id = t.account_id left join own dst on dst.id = t.to_account_id;
$function$;

-- Supabase grants new functions to everyone by default, so take that back first.
revoke execute on function public.qadr_create_api_key(text, text[], int) from public, anon, authenticated;
revoke execute on function public.qadr_api_open(text) from public, anon, authenticated;
revoke execute on function public.qadr_api_households(uuid) from public, anon, authenticated;
revoke execute on function public.qadr_api_ledger(uuid, uuid, date, date) from public, anon, authenticated;
revoke execute on function public.qadr_api_net_worth(uuid) from public, anon, authenticated;
revoke execute on function public.qadr_api_transactions(uuid, date, date, date, uuid, int) from public, anon, authenticated;
grant execute on function public.qadr_create_api_key(text, text[], int) to authenticated;
grant execute on function public.qadr_api_open(text) to service_role;
grant execute on function public.qadr_api_households(uuid) to service_role;
grant execute on function public.qadr_api_ledger(uuid, uuid, date, date) to service_role;
grant execute on function public.qadr_api_net_worth(uuid) to service_role;
grant execute on function public.qadr_api_transactions(uuid, date, date, date, uuid, int) to service_role;

commit;
