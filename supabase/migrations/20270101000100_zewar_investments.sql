-- Connect Zewar, part two: each investment and property Zewar shares becomes its own Net
-- Worth item here, beside the one jewellery item.
--
-- 1. qadr_zewar_links keeps what Zewar last sent about them (already valued, in AED fils),
--    which kinds the person shares, and the Zewar lines removed in this app so they stay away.
-- 2. qadr_net_worth_items.zewar_id ties an item to the Zewar line it shows, once per person.
-- 3. qadr_save_net_worth_item saves zewar_id when it makes an item, and returns the existing
--    item instead of making a second one. It is the live definition (from
--    20261223000100_net_worth_item_inclusion.sql) with only that added.
--
-- Additive only, and safe to run more than once. Run it before deploying the zewar-link
-- function from the same change: that function reads the new columns.
--
-- Rollback (after rolling back the UI and the zewar-link function):
--   alter table public.qadr_zewar_links drop column if exists shares,
--     drop column if exists investments, drop column if exists hidden;
--   drop index if exists public.qadr_net_worth_items_zewar_id_key;
--   alter table public.qadr_net_worth_items drop column if exists zewar_id;
--   then re-run the qadr_save_net_worth_item definition in 20261223000100_net_worth_item_inclusion.sql.

begin;

alter table public.qadr_zewar_links
  -- { jewellery, investments, property } as Zewar last said. Null: an older Zewar, jewellery only.
  add column if not exists shares jsonb check (shares is null or jsonb_typeof(shares) = 'object'),
  -- [{ id, kind, name, valueFils, costFils, priceAt }] for the kinds that are shared.
  add column if not exists investments jsonb not null default '[]'::jsonb
    check (jsonb_typeof(investments) = 'array'),
  -- Zewar ids (and 'jewellery') removed in this app.
  add column if not exists hidden jsonb not null default '[]'::jsonb
    check (jsonb_typeof(hidden) = 'array');

alter table public.qadr_net_worth_items
  add column if not exists zewar_id uuid;

create unique index if not exists qadr_net_worth_items_zewar_id_key
  on public.qadr_net_worth_items (user_id, zewar_id)
  where zewar_id is not null;

create or replace function public.qadr_save_net_worth_item(
  draft jsonb,
  item_id uuid default null::uuid,
  operation_key text default null::text
)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  uid uuid := public.qadr_uid();
  d jsonb := coalesce($1, '{}');
  i public.qadr_net_worth_items;
  linked_id uuid := nullif(d->>'linked_account_id', '')::uuid;
  has_linked boolean := d ? 'linked_account_id';
  included boolean := coalesce((d->>'include_in_net_worth')::boolean, true);
  has_included boolean := d ? 'include_in_net_worth';
  zewar uuid := nullif(d->>'zewar_id', '')::uuid;
  op_hash text := public.qadr_hash(jsonb_build_object('body', jsonb_build_object('draft', d, 'id', $2)));
  prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, $3, 'net-worth-save', op_hash);
  if prev is not null then return prev; end if;

  -- An item for a Zewar line is made once. Asking again returns the one already made, so a
  -- retry after a lost answer can't count the same investment twice.
  if $2 is null and zewar is not null then
    select * into i from public.qadr_net_worth_items x where x.user_id = uid and x.zewar_id = zewar;
    if found then
      return public.qadr_op_store(uid, $3, 'net-worth-save', op_hash, public.qadr_nw_sync(i.id));
    end if;
  end if;

  if linked_id is not null and not public.qadr_can_view_account(linked_id) then
    raise exception 'Choose an accessible account to link.' using errcode = '42501';
  end if;

  if $2 is not null then
    select * into i from public.qadr_net_worth_items x where x.id = $2 for update;
    if not found or i.user_id <> uid then
      raise exception 'This record belongs to another user.' using errcode = '42501';
    end if;
    update public.qadr_net_worth_items x set
      name = coalesce(d->>'name', x.name),
      kind = coalesce(d->>'kind', x.kind),
      category = coalesce(d->>'category', x.category),
      color = coalesce(d->>'color', x.color),
      emoji = case when d ? 'emoji' then nullif(d->>'emoji', '') else x.emoji end,
      notes = coalesce(d->>'notes', x.notes),
      linked_account_id = case when has_linked then linked_id else x.linked_account_id end,
      include_in_net_worth = case when has_included then included else x.include_in_net_worth end
    where x.id = i.id;
    if (d->>'current_value')::bigint is distinct from i.current_value
       or nullif(d->>'as_of_date', '')::date is distinct from i.as_of_date then
      perform public.qadr_nw_add_snapshot(
        uid,
        i.id,
        (d->>'current_value')::bigint,
        nullif(d->>'as_of_date', '')::date,
        'Edited valuation'
      );
    end if;
  else
    insert into public.qadr_net_worth_items (
      user_id, name, kind, category, color, emoji, notes,
      current_value, as_of_date, linked_account_id, include_in_net_worth, zewar_id
    )
    values (
      uid,
      coalesce(d->>'name', ''),
      coalesce(d->>'kind', 'asset'),
      coalesce(d->>'category', 'other_asset'),
      coalesce(d->>'color', ''),
      nullif(d->>'emoji', ''),
      coalesce(d->>'notes', ''),
      coalesce((d->>'current_value')::bigint, 0),
      coalesce(nullif(d->>'as_of_date', '')::date, current_date),
      linked_id,
      included,
      zewar
    )
    returning * into i;
    perform public.qadr_nw_add_snapshot(uid, i.id, i.current_value, i.as_of_date, 'Initial valuation');
  end if;
  return public.qadr_op_store(uid, $3, 'net-worth-save', op_hash, public.qadr_nw_sync(i.id));
end $function$;

commit;
