import assert from "node:assert/strict";
import test from "node:test";
import { PocketBaseBackend } from "../src/backend.ts";
import type { Account, Budget, HouseholdMember } from "../src/domain.ts";
import {
  activeOwners,
  canChangeRole,
  canEditHouseholdRole,
  inviteDaysLeft,
  normalizeInviteEmail,
  planLeave,
  generateDemoInviteCode,
  householdMembersFor,
  isSharedRecord,
  normalizeInviteCode,
  sharedAccountCount,
  sharedBudgetCount,
  userRoleInHousehold,
  validateHouseholdName,
} from "../src/household.ts";

test("validateHouseholdName trims valid names and rejects empty or oversized names", () => {
  assert.equal(validateHouseholdName("  Home  "), "Home");
  assert.throws(() => validateHouseholdName("   "), /Enter a household name/);
  assert.throws(
    () => validateHouseholdName("a".repeat(81)),
    /80 characters or fewer/,
  );
});

test("normalizeInviteCode trims and uppercases codes", () => {
  assert.equal(normalizeInviteCode("  ab12cd34 "), "AB12CD34");
});

test("isSharedRecord distinguishes shared vs private records", () => {
  assert.equal(isSharedRecord({ household_id: "hh1" }), true);
  assert.equal(isSharedRecord({ household_id: null }), false);
  assert.equal(isSharedRecord({ household_id: "" }), false);
  assert.equal(isSharedRecord({ household_id: "   " }), false);
  assert.equal(isSharedRecord({}), false);
});

test("canEditHouseholdRole allows owner and editor only", () => {
  assert.equal(canEditHouseholdRole("owner"), true);
  assert.equal(canEditHouseholdRole("editor"), true);
  assert.equal(canEditHouseholdRole("viewer"), false);
  assert.equal(canEditHouseholdRole(null), false);
  assert.equal(canEditHouseholdRole(undefined), false);
});

test("userRoleInHousehold resolves owner, active members, and ignores pending", () => {
  const members: HouseholdMember[] = [
    {
      id: "m1",
      household_id: "hh1",
      user_id: "u2",
      role: "editor",
      status: "active",
    },
    {
      id: "m2",
      household_id: "hh1",
      user_id: "u3",
      role: "viewer",
      status: "pending",
      invite_code: "ABCD1234",
    },
  ];
  assert.equal(userRoleInHousehold(members, "hh1", "u1", "u1"), "owner");
  assert.equal(userRoleInHousehold(members, "hh1", "u2", "u1"), "editor");
  assert.equal(userRoleInHousehold(members, "hh1", "u3", "u1"), null);
  assert.equal(userRoleInHousehold(members, "hh1", "u4", "u1"), null);
});

test("householdMembersFor filters and sorts owner, editor, viewer, then pending", () => {
  const members: HouseholdMember[] = [
    {
      id: "p1",
      household_id: "hh1",
      user_id: null,
      role: "editor",
      status: "pending",
      invite_code: "CODE1234",
    },
    {
      id: "v1",
      household_id: "hh1",
      user_id: "u3",
      role: "viewer",
      status: "active",
    },
    {
      id: "other",
      household_id: "hh2",
      user_id: "u9",
      role: "owner",
      status: "active",
    },
    {
      id: "o1",
      household_id: "hh1",
      user_id: "u1",
      role: "owner",
      status: "active",
    },
    {
      id: "e1",
      household_id: "hh1",
      user_id: "u2",
      role: "editor",
      status: "active",
    },
  ];
  assert.deepEqual(
    householdMembersFor(members, "hh1").map((m) => m.id),
    ["o1", "e1", "v1", "p1"],
  );
});

test("sharedAccountCount and sharedBudgetCount count records for a household", () => {
  const accounts: Account[] = [
    {
      id: "a1",
      name: "Joint",
      type: "current",
      opening_balance: 0,
      opening_date: "2026-01-01",
      color: "#1d5b48",
      household_id: "hh1",
    },
    {
      id: "a2",
      name: "Private",
      type: "cash",
      opening_balance: 0,
      opening_date: "2026-01-01",
      color: "#1d5b48",
      household_id: null,
    },
  ];
  const budgets: Budget[] = [
    {
      id: "b1",
      category_id: "c1",
      amount: 10000,
      start_month: "2026-01",
      end_month: null,
      household_id: "hh1",
    },
  ];
  assert.equal(sharedAccountCount(accounts, "hh1"), 1);
  assert.equal(sharedBudgetCount(budgets, "hh1"), 1);
});

test("generateDemoInviteCode creates 8-char uppercase alphanumeric codes", () => {
  const code = generateDemoInviteCode();
  assert.match(code, /^[A-Z0-9]{8}$/);
});

test("PocketBaseBackend.loadHouseholds tolerates MissingCollectionError (404)", async () => {
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/auth-with-password")) {
      return new Response(
        JSON.stringify({
          token: "tok",
          record: { id: "u1", email: "a@example.com" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ message: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  };
  const pb = new PocketBaseBackend("http://127.0.0.1:8090", undefined, fakeFetch);
  await pb.signIn("a@example.com", "secret");
  const res = await pb.loadHouseholds();
  assert.deepEqual(res, { households: [], members: [], supported: false });
});

const member = (
  id: string,
  user: string | null,
  role: HouseholdMember["role"],
  extra: Partial<HouseholdMember> = {},
): HouseholdMember => ({
  id,
  household_id: "hh1",
  user_id: user,
  role,
  status: user ? "active" : "pending",
  ...extra,
});

test("userRoleInHousehold ignores a creator who is no longer a member", () => {
  const members = [member("m1", "u2", "owner")];
  assert.equal(userRoleInHousehold(members, "hh1", "u1", "u1"), null);
  assert.equal(userRoleInHousehold(members, "hh1", "u2", "u1"), "owner");
});

test("planLeave: last owner names a successor, co-owner leaves freely, sole member ends it", () => {
  const members = [
    member("o1", "u1", "owner", { joined_at: "2026-01-01" }),
    member("v1", "u3", "viewer", { joined_at: "2026-02-01" }),
    member("e1", "u2", "editor", { joined_at: "2026-03-01" }),
    member("p1", null, "editor", { invite_code: "CODE2345" }),
  ];
  const plan = planLeave(members, "hh1", "u1");
  assert.equal(plan.kind, "needs-successor");
  assert.deepEqual(
    plan.kind === "needs-successor" ? plan.candidates.map((m) => m.id) : [],
    ["e1", "v1"],
  );
  assert.equal(planLeave(members, "hh1", "u2").kind, "simple");

  const coOwned = members.map((m) =>
    m.id === "e1" ? { ...m, role: "owner" as const } : m,
  );
  assert.equal(planLeave(coOwned, "hh1", "u1").kind, "simple");

  assert.equal(
    planLeave([member("o1", "u1", "owner")], "hh1", "u1").kind,
    "last-member",
  );
});

test("canChangeRole keeps at least one owner", () => {
  const solo = member("o1", "u1", "owner");
  const other = member("e1", "u2", "editor");
  assert.equal(canChangeRole([solo, other], solo, "editor"), false);
  assert.equal(canChangeRole([solo, other], other, "owner"), true);
  assert.equal(canChangeRole([solo, other], other, "editor"), false);
  const co = member("o2", "u2", "owner");
  assert.equal(canChangeRole([solo, co], solo, "viewer"), true);
  assert.deepEqual(
    activeOwners([solo, co, other], "hh1").map((m) => m.id),
    ["o1", "o2"],
  );
});

test("inviteDaysLeft and normalizeInviteEmail", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  assert.equal(
    inviteDaysLeft({ invite_expires_at: "2026-12-15T12:00:00Z" }, now),
    7,
  );
  assert.equal(
    inviteDaysLeft({ invite_expires_at: "2026-12-08T13:00:00Z" }, now),
    1,
  );
  assert.equal(
    inviteDaysLeft({ invite_expires_at: "2026-12-08T11:00:00Z" }, now),
    0,
  );
  assert.equal(inviteDaysLeft({ invite_expires_at: null }, now), null);
  assert.equal(
    normalizeInviteEmail("  Partner@Example.TEST "),
    "partner@example.test",
  );
  assert.equal(normalizeInviteEmail("   "), undefined);
  assert.throws(() => normalizeInviteEmail("not-an-email"), /valid email/);
});

test("normalizeRecord keeps household_owned only with a household", async () => {
  const { normalizeRecord } = await import("../src/backendTypes.ts");
  const base = {
    id: "a1",
    name: "Joint",
    type: "current" as const,
    opening_balance: 0,
    opening_date: "2026-01-01",
    color: "#1d5b48",
  };
  assert.equal(
    normalizeRecord("accounts", { ...base, household_id: "hh1", household_owned: true }).household_owned,
    true,
  );
  assert.equal(
    "household_owned" in normalizeRecord("accounts", { ...base, household_owned: true }),
    false,
  );
  assert.equal(
    "household_owned" in normalizeRecord("accounts", { ...base, household_id: "hh1", household_owned: false }),
    false,
  );
});
