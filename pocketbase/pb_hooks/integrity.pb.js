/// <reference path="../pb_data/types.d.ts" />
routerAdd(
  "POST",
  "/api/qadr/goals/{id}/contributions",
  (e) => require(`${__hooks}/integrity_lib.js`).contribute(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "DELETE",
  "/api/qadr/goal-contributions/{id}",
  (e) => require(`${__hooks}/integrity_lib.js`).removeContribution(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "POST",
  "/api/qadr/captured-alerts/{id}/import",
  (e) => require(`${__hooks}/integrity_lib.js`).importAlert(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "POST",
  "/api/qadr/net-worth/items",
  (e) => require(`${__hooks}/integrity_lib.js`).saveItem(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "POST",
  "/api/qadr/net-worth/valuations",
  (e) => require(`${__hooks}/integrity_lib.js`).valueItem(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "DELETE",
  "/api/qadr/net-worth/snapshots/{id}",
  (e) => require(`${__hooks}/integrity_lib.js`).removeSnapshot(e),
  $apis.requireAuth("qadr_users"),
);

routerAdd(
  "POST",
  "/api/qadr/households/share-account",
  (e) => require(`${__hooks}/integrity_lib.js`).shareAccount(e),
  $apis.requireAuth("qadr_users"),
);
routerAdd(
  "POST",
  "/api/qadr/households/share-budget",
  (e) => require(`${__hooks}/integrity_lib.js`).shareBudget(e),
  $apis.requireAuth("qadr_users"),
);
