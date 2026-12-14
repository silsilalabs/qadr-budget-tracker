-- Reconstructed storage/read compatibility only. This introduces no client
-- path for creating household-owned data. The legacy API stays isolated.
begin;

alter table public.qadr_categories
  add column household_owned boolean not null default false,
  alter column user_id drop not null;
alter table public.qadr_categories
  add constraint qadr_category_ownership_check check (
    (household_owned and household_id is not null and user_id is null and btrim(name) <> '')
    or (not household_owned and user_id is not null)
  );
create unique index qadr_categories_owned_household_name_idx
  on public.qadr_categories (household_id, lower(normalize(btrim(name), NFC)))
  where household_owned;

-- To keep old clients from listing/moving/rendering new rows as if they were
-- personal categories, compose with all existing shared-personal policies.
create policy "legacy_category_rows_only" on public.qadr_categories
  as restrictive for all to authenticated
  using (not household_owned) with check (not household_owned);

create function public.qadr_list_owned_categories(p_household_id uuid)
returns setof public.qadr_categories language plpgsql stable security definer set search_path to ''
as $$
begin
  if not public.qadr_is_household_member(p_household_id) then
    raise exception 'Household membership required.' using errcode = '42501';
  end if;
  return query select c.* from public.qadr_categories c
    where c.household_owned and c.household_id = p_household_id
    order by c.name, c.id;
end;
$$;
revoke execute on function public.qadr_list_owned_categories(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.qadr_list_owned_categories(uuid) to authenticated;

-- Reject rewrites to ownership identity regardless of client path (including
-- legacy definer helpers). Remaining personal-row fields retain existing rules.
create function public.qadr_category_ownership_identity_guard()
returns trigger language plpgsql set search_path to ''
as $$
begin
  if new.household_owned is distinct from old.household_owned
     or (old.household_owned and
         (new.household_id is distinct from old.household_id
           or new.user_id is distinct from old.user_id)) then
    raise exception 'Category ownership cannot be changed here.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.qadr_category_ownership_identity_guard()
  from public, anon, authenticated, service_role;
create trigger qadr_category_ownership_identity_guard
  before update of household_owned, household_id, user_id on public.qadr_categories
  for each row execute function public.qadr_category_ownership_identity_guard();

-- Reserve writes to database maintainers until references, backup, and
-- lifecycle handling are available. A service-role HTTP client isn't enough.
create function public.qadr_category_ownership_creation_guard()
returns trigger language plpgsql set search_path to ''
as $$
begin
  if new.household_owned and current_user in ('authenticated', 'anon', 'service_role') then
    raise exception 'Household-owned category writes are not enabled.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function public.qadr_category_ownership_creation_guard()
  from public, anon, authenticated, service_role;
create trigger qadr_category_ownership_creation_guard before insert on public.qadr_categories
  for each row execute function public.qadr_category_ownership_creation_guard();

commit;
