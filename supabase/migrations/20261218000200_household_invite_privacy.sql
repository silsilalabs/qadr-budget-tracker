-- Household fix: only owners can see pending invites.
--
-- hm_select let every active member read every member row of their household,
-- pending invites included. A pending row carries the invite code and the role
-- it grants, so a viewer could copy an editor or owner invite and redeem it from
-- a second account to raise their own access.
--
-- Now active members still see each other, but pending invites (code, role,
-- email lock) are visible only to the household's owners. Owners create and
-- revoke invites; joining goes through qadr_household_join and needs only the
-- code. Safe to re-run.

begin;

drop policy if exists "hm_select" on public.qadr_household_members;
create policy "hm_select" on public.qadr_household_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or (status = 'active' and public.qadr_is_household_member(household_id))
    or public.qadr_is_household_owner(household_id)
  );

commit;
