import type {
  Account,
  Budget,
  Household,
  HouseholdExpense,
  HouseholdMember,
  HouseholdRole,
  HouseholdSettlement,
  Transaction,
} from "./domain.ts";

export const HOUSEHOLD_ROLE_LABELS: Record<HouseholdRole, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

export function validateHouseholdName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new Error("Enter a household name.");
  if (name.length > 80) {
    throw new Error("Household name must be 80 characters or fewer.");
  }
  return name;
}

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isSharedRecord(record: {
  household_id?: string | null;
}): boolean {
  return Boolean(record.household_id && record.household_id.trim());
}

export function canEditHouseholdRole(
  role: HouseholdRole | null | undefined,
): boolean {
  return role === "owner" || role === "editor";
}

export function userRoleInHousehold(
  members: HouseholdMember[],
  householdId: string,
  userId: string,
  ownerId?: string | null,
): HouseholdRole | null {
  const match = members.find(
    (m) =>
      m.household_id === householdId &&
      m.user_id === userId &&
      m.status === "active",
  );
  if (match) return match.role;
  // Older servers may not list the creator as a member row. The creator only
  // counts as owner when nobody else holds the owner role.
  if (ownerId && ownerId === userId) {
    return activeOwners(members, householdId).length === 0 ? "owner" : null;
  }
  return null;
}

export function activeOwners(
  members: HouseholdMember[],
  householdId: string,
): HouseholdMember[] {
  return members.filter(
    (m) =>
      m.household_id === householdId &&
      m.status === "active" &&
      m.role === "owner",
  );
}

/** Active members other than `userId`, best successor first. */
export function successorCandidates(
  members: HouseholdMember[],
  householdId: string,
  userId: string,
): HouseholdMember[] {
  const roleRank = (m: HouseholdMember) =>
    m.role === "owner" ? 0 : m.role === "editor" ? 1 : 2;
  const since = (m: HouseholdMember) => m.joined_at || "9999";
  return members
    .filter(
      (m) =>
        m.household_id === householdId &&
        m.status === "active" &&
        m.user_id &&
        m.user_id !== userId,
    )
    .slice()
    .sort(
      (a, b) => roleRank(a) - roleRank(b) || since(a).localeCompare(since(b)),
    );
}

export type LeavePlan =
  | { kind: "simple" }
  | { kind: "needs-successor"; candidates: HouseholdMember[] }
  | { kind: "last-member" };

/** What happens when `userId` leaves: plain leave, pick a successor, or the household ends. */
export function planLeave(
  members: HouseholdMember[],
  householdId: string,
  userId: string,
): LeavePlan {
  const others = successorCandidates(members, householdId, userId);
  if (others.length === 0) return { kind: "last-member" };
  const role = userRoleInHousehold(members, householdId, userId);
  const otherOwners = activeOwners(members, householdId).filter(
    (m) => m.user_id !== userId,
  );
  if (role === "owner" && otherOwners.length === 0) {
    return { kind: "needs-successor", candidates: others };
  }
  return { kind: "simple" };
}

/** True when the owner may move this member to `nextRole` without leaving no owner. */
export function canChangeRole(
  members: HouseholdMember[],
  member: HouseholdMember,
  nextRole: HouseholdRole,
): boolean {
  if (member.role === nextRole) return false;
  if (member.role !== "owner" || member.status !== "active") return true;
  return activeOwners(members, member.household_id).some(
    (m) => m.id !== member.id,
  );
}

/** Days left on a pending invite: null when it has no expiry, 0 or less when expired. */
export function inviteDaysLeft(
  member: Pick<HouseholdMember, "invite_expires_at">,
  now: Date = new Date(),
): number | null {
  if (!member.invite_expires_at) return null;
  const ms = Date.parse(member.invite_expires_at) - now.getTime();
  if (Number.isNaN(ms)) return null;
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

export function normalizeInviteEmail(raw: string): string | undefined {
  const email = raw.trim().toLowerCase();
  if (!email) return undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid email address, or leave it empty.");
  }
  return email;
}

export function householdMembersFor(
  members: HouseholdMember[],
  householdId: string,
): HouseholdMember[] {
  const rank = (m: HouseholdMember) => {
    if (m.status === "pending") return 3;
    if (m.role === "owner") return 0;
    if (m.role === "editor") return 1;
    return 2;
  };
  return members
    .filter((m) => m.household_id === householdId)
    .slice()
    .sort((a, b) => rank(a) - rank(b));
}

export function sharedAccountCount(
  accounts: Account[],
  householdId: string,
): number {
  return accounts.filter((a) => a.household_id === householdId).length;
}

export function sharedBudgetCount(
  budgets: Budget[],
  householdId: string,
): number {
  return budgets.filter((b) => b.household_id === householdId).length;
}

export function generateDemoInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export interface DemoHouseholdStore {
  households: Household[];
  members: HouseholdMember[];
  /** Shared expenses and settle-ups of the demo's sample household. */
  shared?: { expenses: HouseholdExpense[]; settlements: HouseholdSettlement[] };
}

export function createDemoHouseholdState(): DemoHouseholdStore {
  return { households: [], members: [] };
}

export const DEMO_HOUSEHOLD_ID = "demo-home";
export const DEMO_PARTNER_ID = "demo-partner";
export const DEMO_JOINT_ACCOUNT_ID = "demo-joint";

const isoDay = (base: string, back: number) => {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
};

/**
 * A made-up household for the demo: you and a partner splitting costs
 * equally, a few shared expenses each, and one settle-up. All names and
 * emails are invented.
 */
export function demoSampleHousehold(
  userId: string,
  userEmail: string,
  today: string,
): Required<DemoHouseholdStore> {
  const hid = DEMO_HOUSEHOLD_ID;
  const household: Household = {
    id: hid,
    name: "Our flat",
    owner_id: userId,
    currency: "AED",
    settle_mode: "split",
  };
  const members: HouseholdMember[] = [
    { id: "demo-member-you", household_id: hid, user_id: userId, role: "owner", status: "active", member_email: userEmail },
    { id: "demo-member-partner", household_id: hid, user_id: DEMO_PARTNER_ID, role: "editor", status: "active", member_email: "sam@example.com" },
  ];
  const expense = (id: string, paidBy: string, back: number, payee: string, amount: number, label: string | null): HouseholdExpense => ({
    id,
    household_id: hid,
    paid_by: paidBy,
    transaction_id: null,
    date: isoDay(today, back),
    payee,
    amount,
    currency: "AED",
    category_id: null,
    note: "",
    paid_from_account_id: null,
    paid_from_label: label,
    status: "open",
  });
  return {
    households: [household],
    members,
    shared: {
      expenses: [
        expense("demo-shared-1", userId, 2, "Weekly groceries", 42000, "Everyday credit card"),
        expense("demo-shared-2", DEMO_PARTNER_ID, 5, "Electricity and water", 38000, null),
        expense("demo-shared-3", userId, 9, "Home internet", 29900, "Everyday account"),
        expense("demo-shared-4", DEMO_PARTNER_ID, 12, "Dinner with friends", 26000, null),
      ],
      settlements: [
        {
          id: "demo-settle-1",
          household_id: hid,
          created_by: DEMO_PARTNER_ID,
          from_user: DEMO_PARTNER_ID,
          to_user: userId,
          for_account_id: null,
          amount: 2000,
          currency: "AED",
          date: isoDay(today, 7),
          transaction_id: null,
          note: "",
        },
      ],
    },
  };
}

/** The sample household's joint account and two of its transactions. */
export function demoJointAccount(today: string): { account: Account; transactions: Transaction[] } {
  return {
    account: {
      id: DEMO_JOINT_ACCOUNT_ID,
      name: "Joint household account",
      type: "current",
      currency: "AED",
      opening_balance: 400000,
      opening_date: isoDay(today, 60),
      color: "#3f7d6e",
      household_id: DEMO_HOUSEHOLD_ID,
      household_owned: true,
    },
    transactions: [
      {
        id: "demo-joint-rent",
        type: "expense",
        amount: 550000,
        account_id: DEMO_JOINT_ACCOUNT_ID,
        to_account_id: null,
        category_id: null,
        date: isoDay(today, 3),
        payee: "Monthly rent",
        notes: "",
      },
      {
        id: "demo-joint-topup",
        type: "income",
        amount: 600000,
        account_id: DEMO_JOINT_ACCOUNT_ID,
        to_account_id: null,
        category_id: null,
        date: isoDay(today, 4),
        payee: "Monthly top-up from both of us",
        notes: "",
      },
    ],
  };
}
