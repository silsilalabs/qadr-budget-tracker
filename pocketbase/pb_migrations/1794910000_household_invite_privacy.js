/// <reference path="../pb_data/types.d.ts" />
// Pending household invites carry the invite code and the role it grants, so
// only the household owner may list them. Other members still see active
// members.
const MEMBER =
  "household_id.qadr_household_members_via_household_id.user_id ?= @request.auth.id && household_id.qadr_household_members_via_household_id.status ?= 'active'";
const BEFORE = `@request.auth.collectionName = 'qadr_users' && (user_id = @request.auth.id || household_id.owner_id = @request.auth.id || (${MEMBER}))`;
const AFTER = `@request.auth.collectionName = 'qadr_users' && (user_id = @request.auth.id || household_id.owner_id = @request.auth.id || (status = 'active' && ${MEMBER}))`;

migrate(
  (app) => {
    const members = app.findCollectionByNameOrId("qadr_household_members");
    members.listRule = AFTER;
    members.viewRule = AFTER;
    app.save(members);
  },
  (app) => {
    const members = app.findCollectionByNameOrId("qadr_household_members");
    members.listRule = BEFORE;
    members.viewRule = BEFORE;
    app.save(members);
  },
);
