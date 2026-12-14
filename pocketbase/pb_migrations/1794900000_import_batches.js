/// <reference path="../pb_data/types.d.ts" />
// Additive upgrade: per-user import history (`qadr_import_batches`), the
// PocketBase mirror of supabase/migrations/20261217000200_import_batches.sql.
// `fingerprints` maps each transaction id an import created to its state at
// import time; the app's guarded undo reads it. Transactions are unchanged.
migrate(
  (app) => {
    const owner =
      "@request.auth.collectionName = 'qadr_users' && user_id = @request.auth.id";
    const createOwner =
      "@request.auth.collectionName = 'qadr_users' && @request.body.user_id = @request.auth.id";
    const updateOwner =
      owner +
      " && (@request.body.user_id:isset = false || @request.body.user_id = @request.auth.id)";
    const users = app.findCollectionByNameOrId("qadr_users");
    const count = (name) => ({
      name,
      type: "number",
      required: false,
      onlyInt: true,
      min: 0,
      max: 100000,
    });

    const batches = new Collection({
      id: "qadrimpbatch1",
      name: "qadr_import_batches",
      type: "base",
      listRule: owner,
      viewRule: owner,
      createRule: createOwner,
      updateRule: updateOwner,
      deleteRule: owner,
      fields: [
        {
          name: "user_id",
          type: "relation",
          required: true,
          collectionId: users.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          name: "source",
          type: "select",
          required: true,
          maxSelect: 1,
          values: ["csv", "pdf", "sms", "capture"],
        },
        { name: "imported_at", type: "text", required: true, max: 40 },
        count("included"),
        count("excluded"),
        count("duplicates"),
        { name: "fingerprints", type: "json", maxSize: 2000000 },
      ],
      indexes: [
        "CREATE INDEX idx_qadr_import_batches_user ON qadr_import_batches (user_id)",
      ],
    });
    app.save(batches);
    app
      .db()
      .newQuery(
        `CREATE TRIGGER qadr_import_batches_owner_update BEFORE UPDATE OF user_id ON qadr_import_batches WHEN NEW.user_id!=OLD.user_id BEGIN SELECT RAISE(ABORT,'Ownership cannot be changed'); END`,
      )
      .execute();
  },
  (app) => {
    app
      .db()
      .newQuery("DROP TRIGGER IF EXISTS qadr_import_batches_owner_update")
      .execute();
    try {
      app.delete(app.findCollectionByNameOrId("qadr_import_batches"));
    } catch (_) {
      // Already deleted.
    }
  },
);
