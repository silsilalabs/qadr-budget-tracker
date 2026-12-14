import assert from "node:assert/strict";
import test from "node:test";
import { emptyLedger } from "../src/domain.ts";
import { readCompleteWorkspace, workspacePageSections } from "../src/workspaceData.ts";

test("lazy workspace sends only the required route dependencies", () => {
  assert.deepEqual(workspacePageSections("Overview"), []);
  assert.deepEqual(workspacePageSections("Accounts"), []);
  assert.deepEqual(workspacePageSections("Goals"), ["goals"]);
  assert.deepEqual(workspacePageSections("Recurring"), ["recurring", "loanPlans"]);
  assert.deepEqual(workspacePageSections("Net Worth"), ["netWorth", "recurring", "loanPlans"]);
});

test("backup/restore awaits the full ledger and refuses cross-session results", async () => {
  const ledger = { ...emptyLedger, goals: [{ id: "goal-1" }] as NonNullable<typeof emptyLedger.goals> };
  let active = true;
  const api = {
    load: async () => ledger,
    loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
  };
  assert.deepEqual((await readCompleteWorkspace(api, () => active)).goals, ledger.goals);
  const changedApi = { ...api, load: async () => { active = false; return ledger; } };
  await assert.rejects(readCompleteWorkspace(changedApi, () => active), /session changed/i);
});

test("portable backup refuses to silently omit loan plans or account overrides", async () => {
  const api = {
    load: async () => emptyLedger,
    loadCapturedAlerts: async () => ({ alerts: [], supported: true }),
    loadNetWorthPlanning: async () => ({
      supported: true,
      inclusions: [{ account_id: "loan", include_in_net_worth: true }],
      loanPlans: [],
    }),
  };
  await assert.rejects(readCompleteWorkspace(api, () => true), /database backup/i);
  const restoredBase = await readCompleteWorkspace(api, () => true, "restore");
  assert.equal(restoredBase.net_worth_account_inclusions?.[0].account_id, "loan");
});
