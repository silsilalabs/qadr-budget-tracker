// Additive upgrade: adds per-category monthly budgets. Budgets never change balances; they are compared with expense transactions in the app.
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
    const categories = app.findCollectionByNameOrId("qadr_categories");

    const budgets = new Collection({
      id: "qadrbudgt0001",
      name: "qadr_budgets",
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
          name: "category_id",
          type: "relation",
          required: true,
          collectionId: categories.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        {
          // Monthly limit in integer fils. Not "required" so a zero budget is allowed.
          name: "amount",
          type: "number",
          required: false,
          onlyInt: true,
          min: 0,
          max: 100000000000,
        },
        {
          name: "start_month",
          type: "text",
          required: true,
          pattern: "^[0-9]{4}-[0-9]{2}$",
        },
        {
          // Empty means the budget repeats every month from start_month onward.
          name: "end_month",
          type: "text",
          pattern: "^[0-9]{4}-[0-9]{2}$",
        },
      ],
      indexes: [
        "CREATE INDEX idx_qadr_budgets_user ON qadr_budgets (user_id)",
        "CREATE INDEX idx_qadr_budgets_category ON qadr_budgets (category_id,start_month)",
      ],
    });
    app.save(budgets);

    for (const action of ["INSERT", "UPDATE"]) {
      app
        .db()
        .newQuery(
          `CREATE TRIGGER qadr_budgets_${action.toLowerCase()} BEFORE ${action} ON qadr_budgets BEGIN
      SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM qadr_categories c WHERE c.id=NEW.category_id AND c.user_id=NEW.user_id) THEN RAISE(ABORT,'Category must belong to the same user') END;
      SELECT CASE WHEN NEW.amount IS NULL OR typeof(NEW.amount) NOT IN ('integer','real') OR NEW.amount != CAST(NEW.amount AS INTEGER) OR NEW.amount < 0 OR NEW.amount > 100000000000 THEN RAISE(ABORT,'Budget must be nonnegative integer fils') END;
      SELECT CASE WHEN NEW.start_month IS NULL OR date(NEW.start_month || '-01') IS NULL OR date(NEW.start_month || '-01')!=NEW.start_month || '-01' OR NEW.start_month<'1970-01' OR NEW.start_month>'2100-12' THEN RAISE(ABORT,'Start month must be a valid YYYY-MM month between 1970-01 and 2100-12') END;
      SELECT CASE WHEN COALESCE(NEW.end_month,'')!='' AND (date(NEW.end_month || '-01') IS NULL OR date(NEW.end_month || '-01')!=NEW.end_month || '-01' OR NEW.end_month<NEW.start_month OR NEW.end_month>'2100-12') THEN RAISE(ABORT,'End month must be valid and on or after start month') END;
      SELECT CASE WHEN EXISTS(SELECT 1 FROM qadr_budgets b WHERE b.user_id=NEW.user_id AND b.category_id=NEW.category_id AND b.id!=NEW.id AND b.start_month<=COALESCE(NULLIF(NEW.end_month,''),'9999-12') AND COALESCE(NULLIF(b.end_month,''),'9999-12')>=NEW.start_month) THEN RAISE(ABORT,'Budget months overlap an existing budget for this category') END;
    END`,
        )
        .execute();
    }

    app
      .db()
      .newQuery(
        `CREATE TRIGGER qadr_budgets_owner_update BEFORE UPDATE OF user_id ON qadr_budgets WHEN NEW.user_id!=OLD.user_id BEGIN SELECT RAISE(ABORT,'Budget ownership cannot be changed'); END`,
      )
      .execute();
    app
      .db()
      .newQuery(
        `CREATE TRIGGER qadr_category_delete_budgets AFTER DELETE ON qadr_categories BEGIN DELETE FROM qadr_budgets WHERE category_id=OLD.id; END`,
      )
      .execute();
  },
  (app) => {
    for (const trigger of [
      "qadr_category_delete_budgets",
      "qadr_budgets_owner_update",
      "qadr_budgets_update",
      "qadr_budgets_insert",
    ])
      app.db().newQuery(`DROP TRIGGER IF EXISTS ${trigger}`).execute();
    app.delete(app.findCollectionByNameOrId("qadr_budgets"));
  },
);
