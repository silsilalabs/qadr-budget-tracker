import { expect, test, type Page } from "@playwright/test";

type TestWindow = Window & { workspaceLoads: Array<(outcome: string) => void> };

async function openWithSlowLedger(page: Page, mobile = false) {
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/export const backend = [\s\S]*?;\n/, `
      window.workspaceLoads = [];
      export const backend = {
        kind: "supabase", url: "https://synthetic.invalid",
        getSession: async () => ({ token: "synthetic", user: { id: "fixture-owner", email: "owner@example.test", verified: true } }),
        subscribe: () => () => {}, probeCollection: async () => true, list: async () => [],
        load: () => new Promise((resolve, reject) => window.workspaceLoads.push(async (outcome) => {
          if (outcome === "error") return reject(new Error("Test network failure"));
          if (outcome === "empty") return resolve({ accounts: [], transactions: [], categories: [] });
          try { resolve((await import("/src/demo.ts")).demoLedger()); } catch (error) { reject(error); }
        })),
        loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
        save: async () => { throw new Error("Test save failure"); }
      };
    `);
    await route.fulfill({ response, body });
  });
  await page.goto(`http://127.0.0.1:4184/${mobile ? "?apk=1" : "?login=1"}`);
  await expect.poll(() =>
    page.evaluate(() => (window as TestWindow).workspaceLoads?.length ?? 0),
  ).toBeGreaterThan(0);
}

async function finish(page: Page, outcome: "data" | "empty" | "error") {
  await page.evaluate((value) => {
    for (const done of (window as TestWindow).workspaceLoads.splice(0)) done(value);
  }, outcome);
}

test("initial request uses skeletons; failure can retry and a real empty account list renders", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openWithSlowLedger(page);
  await expect(page.locator(".workspace-sk-hero")).toBeVisible();
  await expect(page.locator(".workspace-sk-grid .workspace-sk-card")).toHaveCount(4);
  await expect(page.getByRole("heading", { name: "On-budget net worth" })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Accounts", exact: true }).click();
  await expect(page.getByText("No accounts yet")).toHaveCount(0);
  await finish(page, "error");
  await expect(page.getByRole("alert")).toContainText("Test network failure");
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".workspace-skeleton")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as TestWindow).workspaceLoads.length)).toBeGreaterThan(0);
  await finish(page, "empty");
  await expect(page.getByText("No accounts yet")).toBeVisible();
});

test("mobile shell shows placeholders and reveals actual data when it arrives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWithSlowLedger(page, true);
  await expect(page.locator(".m-app .workspace-skeleton")).toBeVisible();
  await expect(page.locator(".workspace-sk-card i").first()).toHaveCSS("animation-name", "none");
  await expect(page.locator(".m-mini-acc-card")).toHaveCount(0);
  await finish(page, "data");
  await expect(page.locator(".m-mini-acc-card")).toHaveCount(4);
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
});

test("a background reload leaves the previous data visible", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openWithSlowLedger(page);
  await finish(page, "data");
  await page.getByRole("navigation", { name: "Workspace navigation" })
    .getByRole("button", { name: "Categories", exact: true }).click();
  const categories = page.locator(".compact-row.categories");
  await expect(categories.first()).toBeVisible();
  await page.locator(".category-sort select").selectOption("custom:asc");
  await categories.first().locator(".compact-name b").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move down" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Refreshing workspace" })).toBeVisible();
  await expect(categories.first()).toBeVisible();
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as TestWindow).workspaceLoads.length)).toBeGreaterThan(0);
  await finish(page, "data");
  await expect(page.getByText("Refreshing workspace…")).toHaveCount(0);
  await expect(categories.first()).toBeVisible();
});

type DemandWindow = Window & {
  workspaceReads: string[];
  resolveWorkspacePart: Record<string, (result: "data" | "error") => void>;
};

test("sidebar loads only the requested section, retries a failure, and reuses warm data", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 680 });
  await page.route("**/src/client.ts*", async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replace(/export const backend = [\s\S]*?;\n/, `
      window.workspaceReads = [];
      window.resolveWorkspacePart = {};
      const monthlyCharge = {
        id: "fixture-charge", name: "Scheduled invoice", type: "expense",
        amount: 10000, amount_type: "fixed", account_id: "savings", currency: "AED",
        category_id: null, frequency: "monthly", start_date: new Date().toISOString().slice(0, 7) + "-01",
        end_date: null, status: "active", notes: "",
      };
      const loanPlan = {
        id: "fixture-loan-plan", account_id: "cash", rate_type: "interest_free",
        recurring_schedule_id: monthlyCharge.id, annual_rate_bps: 0, payment_source_account_id: null,
        planned_payment_amount: null, payment_frequency: null, notes: "",
      };
      const partData = {
        goals: { goals: [], goal_contributions: [] },
        recurring: { recurring: [monthlyCharge], recurring_occurrences: [] },
        loanPlans: { loan_payoff_plans: [loanPlan] },
        netWorth: { net_worth_items: [], net_worth_snapshots: [], net_worth_account_inclusions: [] },
      };
      export const backend = {
        kind: "supabase", url: "https://synthetic.invalid",
        getSession: async () => ({ token: "synthetic", user: { id: "fixture-owner", email: "owner@example.test", verified: true } }),
        subscribe: () => () => {}, list: async () => [],
        probeCollection: async () => { window.workspaceReads.push("probe"); return true; },
        load: async () => { window.workspaceReads.push("full"); throw new Error("Unexpected full read"); },
        loadWorkspaceCore: async () => {
          window.workspaceReads.push("core");
          const data = (await import("/src/demo.ts")).demoLedger();
          return { accounts: data.accounts, transactions: data.transactions, categories: data.categories, budgets: data.budgets };
        },
        loadWorkspaceSection: (part) => new Promise((resolve, reject) => {
          window.workspaceReads.push(part);
          window.resolveWorkspacePart[part] = (outcome) => outcome === "error"
            ? reject(new Error("Goals fixture unavailable"))
            : resolve(partData[part]);
        }),
        loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
      };
    `);
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:4184/?login=1");
  const nav = page.getByRole("navigation", { name: "Workspace navigation" });
  const recent = page.getByRole("heading", { name: "On-budget net worth" });
  await expect(recent).toBeVisible();
  const reads = () => page.evaluate(() => (window as DemandWindow).workspaceReads);
  const finishPart = (part: string, result: "data" | "error") =>
    page.evaluate(([k, r]) => (window as DemandWindow).resolveWorkspacePart[k](r as "data" | "error"), [part, result]);
  expect(await reads()).toEqual(["core"]);

  const goals = nav.getByRole("button", { name: "Goals", exact: true });
  const accounts = nav.getByRole("button", { name: "Accounts", exact: true });
  const noGoals = page.getByText("Give your savings a clear destination");
  await goals.click();
  await expect.poll(reads).toEqual(["core", "goals"]);
  await expect(page.locator(".workspace-skeleton")).toBeVisible();
  await expect(noGoals).toHaveCount(0);
  await finishPart("goals", "error");
  await expect(page.getByRole("alert")).toContainText("Goals fixture unavailable");
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(reads).toEqual(["core", "goals", "goals"]);
  await finishPart("goals", "data");
  await expect(noGoals).toBeVisible();
  await accounts.click();
  await expect(page.getByText("Everyday credit card", { exact: true })).toBeVisible();
  await goals.click();
  await expect(noGoals).toBeVisible();
  expect(await reads()).toEqual(["core", "goals", "goals"]);

  const recurring = nav.getByRole("button", { name: "Recurring", exact: true });
  const coldRecurringReads = ["core", "goals", "goals", "recurring", "loanPlans"];
  await recurring.click();
  await expect.poll(reads).toEqual(coldRecurringReads);
  await accounts.click();
  await finishPart("recurring", "data");
  await expect(page.getByText("Everyday credit card", { exact: true })).toBeVisible();
  await recurring.click();
  // Schedules alone are incomplete: payoff-plan associations classify and
  // enable eligible historical payments for otherwise ordinary expenses.
  await expect(page.locator(".workspace-skeleton")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Insights" })).toHaveCount(0);
  await finishPart("loanPlans", "data");
  await page.getByRole("tab", { name: "Insights" }).click();
  await expect(page.getByRole("region", { name: "Housing commitments vs debt payments" }))
    .toContainText("Scheduled invoice");
  expect(await reads()).toEqual(coldRecurringReads);

  await nav.locator('[data-tour="nav-overview"]').click();
  await expect(recent).toBeVisible();
  expect(await reads()).not.toContain("netWorth");
  // The optional Net Worth snapshot fetches when its card nears the viewport,
  // not when Home's on-budget chart is first rendered.
  await page.locator(".workspace-skeleton").scrollIntoViewIfNeeded();
  await expect.poll(reads).toEqual([...coldRecurringReads, "netWorth"]);
  await expect(page.getByText("NET WORTH SNAPSHOT", { exact: true })).toHaveCount(0);
  await finishPart("netWorth", "data");
  await expect(page.getByText("NET WORTH SNAPSHOT", { exact: true })).toBeVisible();
  await nav.getByRole("button", { name: "Net Worth", exact: true }).click();
  await expect(page.locator(".workspace-skeleton")).toHaveCount(0);
  expect(await reads()).toEqual([...coldRecurringReads, "netWorth"]);
});
