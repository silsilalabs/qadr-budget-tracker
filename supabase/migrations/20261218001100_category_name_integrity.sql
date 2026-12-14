-- Fix 9 (part): personal category names are unique per person, the way
-- account names already are (20261212000700) and household-owned category
-- names already are (qadr_categories_owned_household_name_idx).
--
-- Existing duplicates are left alone: they share one claim until every copy
-- is removed or renamed. New categories, renames, and moves back into a
-- person's own categories can't create a new clash. Same name rules as
-- accounts (trim, NFC, lowercase). Safe to re-run.
begin;
lock table public.qadr_categories in share row exclusive mode;

create schema if not exists qadr_category_integrity;
revoke all on schema qadr_category_integrity from public, anon, authenticated, service_role;

create table if not exists qadr_category_integrity.claims (
  user_id uuid not null,
  name_hash bytea not null,
  uses int not null check (uses >= 0),
  primary key (user_id, name_hash)
);
revoke all on table qadr_category_integrity.claims from public, anon, authenticated, service_role;

truncate table qadr_category_integrity.claims;
insert into qadr_category_integrity.claims (user_id, name_hash, uses)
select c.user_id, qadr_account_integrity.name_hash(c.name), count(*)::int
from public.qadr_categories c
where not c.household_owned and c.user_id is not null
group by 1, 2;

create or replace function qadr_category_integrity.update_claim()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  old_personal boolean := false;
  new_personal boolean := false;
  old_hash bytea;
  new_hash bytea;
begin
  if tg_op = 'TRUNCATE' then
    truncate table qadr_category_integrity.claims;
    return null;
  end if;
  if tg_op <> 'INSERT' then
    old_personal := not old.household_owned and old.user_id is not null;
    if old_personal then old_hash := qadr_account_integrity.name_hash(old.name); end if;
  end if;
  if tg_op <> 'DELETE' then
    new_personal := not new.household_owned and new.user_id is not null;
    if new_personal then new_hash := qadr_account_integrity.name_hash(new.name); end if;
  end if;
  if tg_op = 'UPDATE' and old_personal and new_personal
     and old.user_id = new.user_id and old_hash = new_hash then
    -- Sharing, colour/emoji edits and case-only renames keep their claim.
    return null;
  end if;

  if new_personal then
    if qadr_account_integrity.name_key(new.name) = '' then
      raise exception 'Enter a category name.' using errcode = '23514';
    end if;
    -- The primary key serialises concurrent writes; no race-prone lookup.
    insert into qadr_category_integrity.claims (user_id, name_hash, uses)
    values (new.user_id, new_hash, 1)
    on conflict (user_id, name_hash) do nothing;
    if not found then
      raise exception 'You already have a category called "%". Pick another name.', pg_catalog.btrim(new.name)
        using errcode = '23505';
    end if;
  end if;
  if old_personal then
    update qadr_category_integrity.claims set uses = uses - 1
     where user_id = old.user_id and name_hash = old_hash;
    delete from qadr_category_integrity.claims
     where user_id = old.user_id and name_hash = old_hash and uses = 0;
  end if;
  return null;
end;
$$;
revoke all on function qadr_category_integrity.update_claim() from public, anon, authenticated, service_role;

drop trigger if exists qadr_category_name_claim on public.qadr_categories;
create trigger qadr_category_name_claim
after insert or update of user_id, household_owned, name or delete on public.qadr_categories
for each row execute function qadr_category_integrity.update_claim();

drop trigger if exists qadr_category_name_truncate on public.qadr_categories;
create trigger qadr_category_name_truncate after truncate on public.qadr_categories
for each statement execute function qadr_category_integrity.update_claim();
commit;
