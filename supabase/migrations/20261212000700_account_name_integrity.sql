-- Enforce scoped account names on future writes without renaming existing rows.
begin;
lock table public.qadr_accounts in share row exclusive mode;

create schema if not exists qadr_account_integrity;
revoke all on schema qadr_account_integrity from public, anon, authenticated, service_role;

create or replace function qadr_account_integrity.name_key(value text)
returns text language sql immutable strict set search_path = ''
as $$
  -- Match ECMAScript trim() + NFC + Unicode root lowercase + NFC.
  select pg_catalog.normalize(
    pg_catalog.lower(
      pg_catalog.normalize(pg_catalog.btrim(
        value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'
      ), 'NFC') collate pg_catalog."und-x-icu"
    ), 'NFC'
  );
$$;
revoke all on function qadr_account_integrity.name_key(text) from public, anon, authenticated, service_role;

create or replace function qadr_account_integrity.name_hash(value text)
returns bytea language sql immutable strict set search_path = ''
as $$
  select pg_catalog.sha256(pg_catalog.convert_to(qadr_account_integrity.name_key(value), 'UTF8'));
$$;
revoke all on function qadr_account_integrity.name_hash(text) from public, anon, authenticated, service_role;

create table if not exists qadr_account_integrity.claims (
  household_owned boolean not null,
  scope_id uuid not null,
  -- Fixed-size key avoids index length limits even for unbounded legacy names.
  name_hash bytea not null,
  uses int not null check (uses >= 0),
  primary key (household_owned, scope_id, name_hash)
);
revoke all on table qadr_account_integrity.claims from public, anon, authenticated, service_role;

-- Existing duplicates reserve one key together until every copy is removed
-- or given another name. Rebuild from authoritative accounts on a rerun.
truncate table qadr_account_integrity.claims;
insert into qadr_account_integrity.claims (household_owned, scope_id, name_hash, uses)
select a.household_owned,
       case when a.household_owned then a.household_id else a.user_id end,
       qadr_account_integrity.name_hash(a.name),
       count(*)::int
from public.qadr_accounts a
group by 1, 2, 3;

create or replace function qadr_account_integrity.update_claim()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  old_scope uuid;
  new_scope uuid;
  old_hash bytea;
  new_hash bytea;
begin
  if tg_op = 'TRUNCATE' then
    truncate table qadr_account_integrity.claims;
    return null;
  end if;
  if tg_op <> 'INSERT' then
    old_scope := case when old.household_owned then old.household_id else old.user_id end;
    old_hash := qadr_account_integrity.name_hash(old.name);
  end if;
  if tg_op <> 'DELETE' then
    new_scope := case when new.household_owned then new.household_id else new.user_id end;
    new_hash := qadr_account_integrity.name_hash(new.name);
    if tg_op = 'UPDATE'
       and old.household_owned = new.household_owned and old_scope = new_scope
       and old_hash = new_hash then
      -- Sharing/unsharing personal accounts, reassigning a joint creator,
      -- and edits that leave the normalized name unchanged preserve claims.
      return null;
    end if;

    if qadr_account_integrity.name_key(new.name) = '' then
      raise exception 'Enter an account name.' using errcode = '23514';
    end if;
    -- The unique index serializes writes at all isolation levels; there is no
    -- race-prone SELECT of accounts and no row-level access bypass for users.
    insert into qadr_account_integrity.claims (household_owned, scope_id, name_hash, uses)
    values (new.household_owned, new_scope, new_hash, 1)
    on conflict (household_owned, scope_id, name_hash) do nothing;
    if not found then
      raise exception 'An account with that name already exists in the destination. Rename the account first.'
        using errcode = '23505';
    end if;
  end if;
  if tg_op <> 'INSERT' then
    update qadr_account_integrity.claims
       set uses = uses - 1
     where household_owned = old.household_owned and scope_id = old_scope and name_hash = old_hash;
    delete from qadr_account_integrity.claims
     where household_owned = old.household_owned and scope_id = old_scope and name_hash = old_hash and uses = 0;
  end if;
  return null;
end;
$$;
revoke all on function qadr_account_integrity.update_claim() from public, anon, authenticated, service_role;

-- AFTER deals only with rows that passed their normal access policies, without
-- exposing inaccessible names or changing any account or transaction ID.
drop trigger if exists qadr_account_name_claim on public.qadr_accounts;
create trigger qadr_account_name_claim
after insert or update of user_id, household_id, household_owned, name or delete on public.qadr_accounts
for each row execute function qadr_account_integrity.update_claim();

drop trigger if exists qadr_account_name_truncate on public.qadr_accounts;
create trigger qadr_account_name_truncate after truncate on public.qadr_accounts
for each statement execute function qadr_account_integrity.update_claim();
commit;
