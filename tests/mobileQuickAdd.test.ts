import assert from "node:assert/strict";
import test from "node:test";
import type { Account } from "../src/domain.ts";
import { workspaceDefaultAccount } from "../src/quickAddLogic.ts";

const ME = "user-me";
const acct = (id: string, extra: Partial<Account> = {}): Account =>
  ({ id, name: id, type: "checking", user_id: ME, ...extra }) as Account;

const personal = acct("personal");
const sharedIn = acct("shared-in", { household_id: "home" });
const joint = acct("joint", { household_id: "home", household_owned: true, user_id: "user-other" });
const accounts = [personal, sharedIn, joint];

test("keeps the remembered account while it fits the workspace", () => {
  assert.equal(workspaceDefaultAccount(accounts, "all", ME, "joint"), "joint");
  assert.equal(workspaceDefaultAccount(accounts, "me", ME, "shared-in"), "shared-in");
  assert.equal(workspaceDefaultAccount(accounts, "home", ME, "shared-in"), "shared-in");
});

test("a household starts on its joint account when the remembered one is elsewhere", () => {
  assert.equal(workspaceDefaultAccount(accounts, "home", ME, "personal"), "joint");
});

test("Me starts on your own account when the remembered one is the joint account", () => {
  assert.equal(workspaceDefaultAccount(accounts, "me", ME, "joint"), "personal");
});

test("falls back to the remembered account when nothing fits", () => {
  assert.equal(workspaceDefaultAccount([joint], "me", ME, "joint"), "joint");
  assert.equal(workspaceDefaultAccount([], "me", ME, null), undefined);
});
