-- Leave a tracked Net Worth item out of Net Worth.
--
-- A tracked item (gold valued by weight, the Zewar total, a car, anything else) can be
-- kept with its value and history but left out of every Net Worth total. Items count by
-- default, so nothing changes until someone switches one off.
--
-- Adds one column and teaches qadr_save_net_worth_item to save it. The function is the
-- live one with only the new column added. Safe to run more than once.
--
-- Rollback (after rolling back the UI):
--   alter table public.qadr_net_worth_items drop column if exists include_in_net_worth;
--   then re-run the qadr_save_net_worth_item definition in 20261213000000_net_worth_loan_planning.sql.

begin;

alter table public.qadr_net_worth_items
  add column if not exists include_in_net_worth boolean not null default true;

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
  op_hash text := public.qadr_hash(jsonb_build_object('body', jsonb_build_object('draft', d, 'id', $2)));
  prev jsonb;
begin
  prev := public.qadr_op_lookup(uid, $3, 'net-worth-save', op_hash);
  if prev is not null then return prev; end if;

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
      current_value, as_of_date, linked_account_id, include_in_net_worth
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
      included
    )
    returning * into i;
    perform public.qadr_nw_add_snapshot(uid, i.id, i.current_value, i.as_of_date, 'Initial valuation');
  end if;
  return public.qadr_op_store(uid, $3, 'net-worth-save', op_hash, public.qadr_nw_sync(i.id));
end $function$;

commit;
