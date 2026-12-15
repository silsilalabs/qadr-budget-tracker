import { mainCurrency } from "./currency";
import { translateText as uiText } from "./i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ExpenseSharesInput, SettleHouseholdInput } from "./backendTypes";
import { OwnedHouseholdCategories, type OwnedCategoryBackend } from "./OwnedHouseholdCategories";
import { SharedExpensesPanel } from "./SharedExpensesPanel";
import { HouseholdCurrency } from "./HouseholdCurrency";
import type { HouseholdBalances } from "./sharedExpenses";
import { HouseholdActivityFeed } from "./HouseholdActivityFeed";
import { HouseholdMonthClosePanel } from "./HouseholdMonthClosePanel";
import { confirmDialog } from "./dialogStore";
import { downloadBlob } from "./export";
import { householdToCsv } from "./householdExport";
import {
  Check,
  Copy,
  LogOut,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  errorMessage,
  money,
  today,
  type Account,
  type Budget,
  type Category,
  type Household,
  type HouseholdDeparture,
  type HouseholdDeleteRequest,
  type HouseholdActivity,
  type HouseholdExpense,
  type HouseholdMember,
  type HouseholdRole,
  type HouseholdSettleMode,
  type HouseholdSettlement,
} from "./domain";
import {
  HOUSEHOLD_ROLE_LABELS,
  canChangeRole,
  generateDemoInviteCode,
  householdMembersFor,
  inviteDaysLeft,
  normalizeInviteCode,
  normalizeInviteEmail,
  planLeave,
  userRoleInHousehold,
  validateHouseholdName,
} from "./household";
import {
  DEMO_USER_EMAIL,
  DEMO_USER_ID,
  demoExpenseShares,
  demoHouseholdActivity,
  demoHouseholdStore,
  notifyDemoHousehold,
  seedDemoHousehold,
} from "./demoHousehold";

// The demo has no server: its households live in one shared store.
const demoStore = demoHouseholdStore;

export type HouseholdSection =
  "expenses" | "members" | "accounts" | "budgets" | "categories";

export function HouseholdSettings({
  demo,
  userId,
  userEmail,
  accounts,
  budgets,
  categories,
  busy,
  onLoadHouseholds,
  onCreateHousehold,
  onCreateInvite,
  onJoinHousehold,
  onLeaveHousehold,
  onDeleteHousehold,
  onLoadDeleteRequests,
  onCancelDelete,
  onSetMemberRole,
  onRemoveMember,
  onToggleAccountShare,
  onCreateAccount,
  onGiveAccountToHousehold,
  onToggleBudgetShare,
  onToggleCategoryShare,
  ownedCategoryBackend,
  onReloadLedger,
  onDemoSample,
  onDemoHouseholdGone,
  onLoadSharedExpenses,
  onLoadActivity,
  onSettle,
  onDeleteSettlement,
  onSetSettleMode,
  onSetHouseholdCurrency,
  onLoadBalances,
  onSetExpenseShares,
  section,
  onOpenBudgets,
}: {
  /** Show one part only (a page of the Household section); all parts when unset. */
  section?: HouseholdSection;
  /** Opens the Budgets page showing this household's budgets. */
  onOpenBudgets?: (householdId: string) => void;
  demo: boolean;
  userId?: string;
  userEmail?: string;
  accounts: Account[];
  budgets: Budget[];
  categories: Category[];
  ownedCategoryBackend?: OwnedCategoryBackend;
  busy?: boolean;
  onLoadHouseholds?: () => Promise<{
    households: Household[];
    members: HouseholdMember[];
    supported: boolean;
  }>;
  onCreateHousehold?: (name: string) => Promise<{
    household: Household;
    member: HouseholdMember;
  }>;
  onCreateInvite?: (
    householdId: string,
    role: HouseholdRole,
    inviteEmail?: string,
  ) => Promise<HouseholdMember>;
  onJoinHousehold?: (inviteCode: string) => Promise<{
    household: Household;
    member: HouseholdMember;
  }>;
  onLeaveHousehold?: (
    householdId: string,
    successorMemberId?: string,
    keepBalance?: boolean,
  ) => Promise<void>;
  onDeleteHousehold?: (
    householdId: string,
    confirmName: string,
  ) => Promise<{ deleted: boolean; waitingFor: string[] }>;
  onLoadDeleteRequests?: () => Promise<HouseholdDeleteRequest[]>;
  onCancelDelete?: (householdId: string) => Promise<void>;
  onSetMemberRole?: (
    memberId: string,
    role: HouseholdRole,
  ) => Promise<HouseholdMember>;
  onRemoveMember?: (memberId: string, keepBalance?: boolean) => Promise<void>;
  onToggleAccountShare: (
    accountId: string,
    householdId: string | null,
  ) => Promise<void>;
  onCreateAccount?: (home: { id: string; name: string }) => void;
  onGiveAccountToHousehold?: (accountId: string) => Promise<void>;
  onToggleBudgetShare?: (
    budgetId: string,
    householdId: string | null,
  ) => Promise<void>;
  onToggleCategoryShare?: (
    categoryId: string,
    householdId: string | null,
  ) => Promise<void>;
  onReloadLedger?: () => Promise<void>;
  /** Demo only: add the sample household's joint account to the ledger. */
  onDemoSample?: () => void;
  /** Demo only: take a household you left or deleted out of the ledger. */
  onDemoHouseholdGone?: (householdId: string) => void;
  onLoadSharedExpenses?: () => Promise<{
    expenses: HouseholdExpense[];
    settlements: HouseholdSettlement[];
    departures?: HouseholdDeparture[];
    supported: boolean;
  }>;
  onLoadActivity?: (householdId: string) => Promise<HouseholdActivity[] | null>;
  onSettle?: (input: SettleHouseholdInput) => Promise<void>;
  onDeleteSettlement?: (id: string, removeTransfer?: boolean) => Promise<void>;
  onSetExpenseShares?: (
    expenseId: string,
    shares: ExpenseSharesInput | null,
  ) => Promise<void>;
  onSetSettleMode?: (
    householdId: string,
    mode: HouseholdSettleMode,
  ) => Promise<Household>;
  /** Owners: change the household's currency; budgets convert at `rate`. */
  onSetHouseholdCurrency?: (
    householdId: string,
    from: string,
    to: string,
    rate: number | null,
  ) => Promise<Household>;
  /** Balances worked out on the server, in the household's currency. */
  onLoadBalances?: (householdId: string) => Promise<HouseholdBalances | null>;
}) {
  const effectiveUserId = demo ? DEMO_USER_ID : (userId ?? "");
  const effectiveEmail = demo ? DEMO_USER_EMAIL : (userEmail ?? "");

  const [households, setHouseholds] = useState<Household[]>(() =>
    demo ? [...demoStore.households] : [],
  );
  const [members, setMembers] = useState<HouseholdMember[]>(() =>
    demo ? [...demoStore.members] : [],
  );
  const [supported, setSupported] = useState(true);
  const [loading, setLoading] = useState(!demo);
  const [working, setWorking] = useState(false);
  const [newName, setNewName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [inviteRole, setInviteRole] = useState<HouseholdRole>("editor");
  const [inviteEmail, setInviteEmail] = useState("");
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [successorId, setSuccessorId] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteName, setDeleteName] = useState("");
  const [deleteRequests, setDeleteRequests] = useState<HouseholdDeleteRequest[]>([]);
  const refreshDeleteRequests = useCallback(async () => {
    if (demo || !onLoadDeleteRequests) return;
    try {
      setDeleteRequests(await onLoadDeleteRequests());
    } catch {
      setDeleteRequests([]);
    }
  }, [demo, onLoadDeleteRequests]);
  useEffect(() => {
    void refreshDeleteRequests();
  }, [refreshDeleteRequests]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (demo || !onLoadHouseholds) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    onLoadHouseholds()
      .then((res) => {
        if (!active) return;
        setHouseholds(res.households);
        setMembers(res.members);
        setSupported(res.supported);
      })
      .catch((e) => {
        if (!active) return;
        setError(errorMessage(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [demo, onLoadHouseholds]);

  const [activityKey, setActivityKey] = useState(0);
  const [shared, setShared] = useState<{
    expenses: HouseholdExpense[];
    settlements: HouseholdSettlement[];
    departures?: HouseholdDeparture[];
  } | null>(() => (demo ? (demoStore.shared ?? null) : null));
  // True once shared expenses have loaded (or don't apply), so a copy made
  // before then can't leave them out.
  const [sharedReady, setSharedReady] = useState(demo || !onLoadSharedExpenses);
  const refreshShared = useCallback(async () => {
    if (demo || !onLoadSharedExpenses) return;
    try {
      const res = await onLoadSharedExpenses();
      setShared(res.supported ? res : null);
      setSharedReady(true);
      setActivityKey((k) => k + 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [demo, onLoadSharedExpenses]);
  useEffect(() => {
    void refreshShared();
  }, [refreshShared]);

  // The demo starts with a made-up household. After leaving or deleting it,
  // the sample can be brought back to look around again.
  function loadDemoSample() {
    seedDemoHousehold(today());
    setHouseholds([...demoStore.households]);
    setMembers([...demoStore.members]);
    setShared(demoStore.shared ?? null);
    setActivityKey((k) => k + 1);
    onDemoSample?.();
    setStatus(uiText("Added a sample household. Everything in it is made up."));
  }

  // Every demo change goes through these states, so the rest of the app
  // (the Me / Home / Everything switch, stats) hears about it here.
  useEffect(() => {
    if (demo) notifyDemoHousehold();
  }, [demo, households, members, shared]);

  function saveDemoShared(next: NonNullable<typeof shared>) {
    demoStore.shared = next;
    setShared(next);
    setActivityKey((k) => k + 1);
  }

  async function demoSettle(input: SettleHouseholdInput) {
    const home = households.find((h) => h.id === input.householdId);
    // "Household pays back": the household pays a member. "Split": one member pays another.
    const reimburse = (home?.settle_mode ?? "reimburse") === "reimburse";
    const settlement: HouseholdSettlement = {
      id: `demo-settle-${Date.now()}`,
      household_id: input.householdId,
      created_by: effectiveUserId,
      from_user: reimburse ? null : (input.fromUser ?? effectiveUserId),
      to_user: reimburse
        ? (input.toUser ?? effectiveUserId)
        : (input.toUser ?? null),
      for_account_id: input.forAccountId ?? null,
      amount: Math.trunc(input.amount),
      currency: input.currency ?? home?.currency ?? mainCurrency(),
      date: input.date ?? today(),
      transaction_id: null,
      note: input.note ?? "",
    };
    saveDemoShared({
      ...shared,
      expenses: shared?.expenses ?? [],
      settlements: [...(shared?.settlements ?? []), settlement],
    });
  }

  async function demoDeleteSettlement(id: string) {
    saveDemoShared({
      ...shared,
      expenses: shared?.expenses ?? [],
      settlements: (shared?.settlements ?? []).filter((s) => s.id !== id),
    });
  }

  async function demoSetExpenseShares(
    expenseId: string,
    shares: ExpenseSharesInput | null,
  ) {
    saveDemoShared({
      ...shared,
      settlements: shared?.settlements ?? [],
      expenses: (shared?.expenses ?? []).map((e) => {
        if (e.id !== expenseId) return e;
        const memberIds = demoStore.members
          .filter(
            (m) =>
              m.household_id === e.household_id &&
              m.status === "active" &&
              !!m.user_id,
          )
          .map((m) => m.user_id!);
        return { ...e, shares: demoExpenseShares(e, shares, memberIds) };
      }),
    });
  }

  // The demo has no household-owned budgets, so nothing needs converting.
  function demoSetCurrency(householdId: string, currency: string) {
    demoStore.households = demoStore.households.map((h) =>
      h.id === householdId ? { ...h, currency } : h,
    );
    setHouseholds([...demoStore.households]);
  }

  function demoSetSettleMode(householdId: string, mode: HouseholdSettleMode) {
    demoStore.households = demoStore.households.map((h) =>
      h.id === householdId ? { ...h, settle_mode: mode } : h,
    );
    setHouseholds([...demoStore.households]);
  }

  // Stable, so the feed only reloads when activityKey changes.
  const demoActivity = useCallback(
    async (householdId: string) => demoHouseholdActivity(householdId, demoStore),
    [],
  );
  const activityLoader = demo ? demoActivity : onLoadActivity;
  const liveSettlementIds = useMemo(
    () => (shared ? new Set(shared.settlements.map((x) => x.id)) : undefined),
    [shared],
  );

  const disabled = Boolean(busy || loading || working || !supported);
  const show = (part: HouseholdSection) => !section || section === part;
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  async function handleCreateHousehold(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("");
    try {
      const name = validateHouseholdName(newName);
      setWorking(true);
      if (demo) {
        const hh: Household = {
          id: `hh-${Date.now()}`,
          name,
          owner_id: effectiveUserId,
        };
        const member: HouseholdMember = {
          id: `hm-${Date.now()}`,
          household_id: hh.id,
          user_id: effectiveUserId,
          role: "owner",
          status: "active",
          member_email: effectiveEmail,
        };
        demoStore.households = [...demoStore.households, hh];
        demoStore.members = [...demoStore.members, member];
        setHouseholds([...demoStore.households]);
        setMembers([...demoStore.members]);
      } else if (onCreateHousehold) {
        const res = await onCreateHousehold(name);
        setHouseholds((prev) => [...prev, res.household]);
        setMembers((prev) => [...prev, res.member]);
      }
      setNewName("");
      setStatus(`Created household "${name}".`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function handleJoinHousehold(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setStatus("");
    const code = normalizeInviteCode(joinCode);
    if (!code) {
      setError("Enter an invite code.");
      return;
    }
    try {
      setWorking(true);
      if (demo) {
        const invite = demoStore.members.find(
          (m) => m.status === "pending" && m.invite_code === code,
        );
        if (!invite) {
          throw new Error("Invalid or expired invite code.");
        }
        invite.user_id = effectiveUserId;
        invite.status = "active";
        invite.invite_code = undefined;
        invite.member_email = effectiveEmail;
        setHouseholds([...demoStore.households]);
        setMembers([...demoStore.members]);
        setStatus("Joined household.");
      } else if (onJoinHousehold) {
        const res = await onJoinHousehold(code);
        setHouseholds((prev) =>
          prev.some((h) => h.id === res.household.id)
            ? prev
            : [...prev, res.household],
        );
        setMembers((prev) => [
          ...prev.filter((m) => m.id !== res.member.id),
          res.member,
        ]);
        if (onLoadHouseholds) {
          const fresh = await onLoadHouseholds();
          setHouseholds(fresh.households);
          setMembers(fresh.members);
        }
        await onReloadLedger?.();
        setStatus(`Joined "${res.household.name}".`);
      }
      setJoinCode("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function handleGenerateInvite(householdId: string) {
    setError("");
    setStatus("");
    try {
      setWorking(true);
      const email = normalizeInviteEmail(inviteEmail);
      if (demo) {
        const invite: HouseholdMember = {
          id: `hm-${Date.now()}`,
          household_id: householdId,
          user_id: null,
          role: inviteRole,
          status: "pending",
          invite_code: generateDemoInviteCode(),
          invite_expires_at: new Date(
            Date.now() + 7 * 86_400_000,
          ).toISOString(),
          invite_email: email ?? null,
        };
        demoStore.members = [...demoStore.members, invite];
        setMembers([...demoStore.members]);
      } else if (onCreateInvite) {
        const invite = await onCreateInvite(householdId, inviteRole, email);
        setMembers((prev) => [...prev, invite]);
      }
      setInviteEmail("");
      setStatus(uiText("Invite code generated. It works for 7 days."));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function refreshAfterChange() {
    if (demo) {
      setHouseholds([...demoStore.households]);
      setMembers([...demoStore.members]);
      return;
    }
    if (onLoadHouseholds) {
      const fresh = await onLoadHouseholds();
      setHouseholds(fresh.households);
      setMembers(fresh.members);
    }
  }

  // Demo: once you leave or delete a household, its shared expenses go and
  // what it owned leaves your ledger; what you shared becomes private again.
  async function demoReleaseAccounts(householdId: string) {
    if (demoStore.shared) {
      const next = {
        ...demoStore.shared,
        expenses: demoStore.shared.expenses.filter(
          (e) => e.household_id !== householdId,
        ),
        settlements: demoStore.shared.settlements.filter(
          (x) => x.household_id !== householdId,
        ),
      };
      demoStore.shared = next;
      setShared(next);
    }
    if (onDemoHouseholdGone) {
      onDemoHouseholdGone(householdId);
      return;
    }
    await Promise.all(
      accounts
        .filter((a) => a.household_id === householdId)
        .map((a) => onToggleAccountShare(a.id, null)),
    );
  }

  // What someone still owes or is owed in a household, per currency, from
  // the server. Empty when nothing is open or the server can't say.
  async function openBalance(
    householdId: string,
    uid: string | null,
  ): Promise<{ amount: number; currency: string }[]> {
    if (demo || !onLoadBalances || !uid) return [];
    try {
      const b = await onLoadBalances(householdId);
      const p = b?.people.find((x) => x.userId === uid);
      return p
        ? Object.entries(p.byCurrency)
            .filter(([, v]) => v !== 0)
            .map(([currency, amount]) => ({ amount, currency }))
        : [];
    } catch {
      return [];
    }
  }

  function balanceSentence(
    open: { amount: number; currency: string }[],
    who: string | null,
  ): string {
    return open
      .map(({ amount, currency }) =>
        who === null
          ? amount > 0
            ? `${uiText("You're owed")} ${money(amount, currency)}.`
            : `${uiText("You owe")} ${money(-amount, currency)}.`
          : amount > 0
            ? `${who} ${uiText("is owed")} ${money(amount, currency)}.`
            : `${who} ${uiText("owes")} ${money(-amount, currency)}.`,
      )
      .join(" ");
  }

  // Leaving with money still owed asks first. Returns null when they cancel.
  async function confirmLeaveWithBalance(
    householdId: string,
  ): Promise<boolean | null> {
    const open = await openBalance(householdId, effectiveUserId);
    if (!open.length) return false;
    const ok = await confirmDialog({
      title: uiText("You still have an open balance"),
      message: `${balanceSentence(open, null)} ${uiText(
        "Settle up first, or leave now and keep the balance on record so the others can still settle with you.",
      )}`,
      confirmLabel: uiText("Leave and keep the balance"),
      tone: "danger",
    });
    return ok ? true : null;
  }

  async function startLeave(household: Household) {
    setError("");
    setStatus("");
    const plan = planLeave(members, household.id, effectiveUserId);
    if (plan.kind === "needs-successor") {
      setLeavingId(household.id);
      setSuccessorId(plan.candidates[0]?.id ?? "");
      return;
    }
    if (plan.kind !== "last-member") {
      const keep = await confirmLeaveWithBalance(household.id);
      if (keep === null) return;
      if (keep) {
        await finishLeave(household, undefined, true);
        return;
      }
    }
    const ok = await confirmDialog({
      title: uiText("Leave household?"),
      message:
        plan.kind === "last-member"
          ? uiText(
              "You're the only member, so the household will be deleted. Accounts and budgets you shared become private again.",
            )
          : uiText(
              "The household stays for everyone else. Accounts and budgets you shared become private again, and you lose access to the rest.",
            ),
      confirmLabel: uiText("Leave household"),
      tone: "danger",
    });
    if (ok) await finishLeave(household, undefined);
  }

  async function leaveWithSuccessor(household: Household, successor: string) {
    const keep = await confirmLeaveWithBalance(household.id);
    if (keep === null) return;
    await finishLeave(household, successor, keep);
  }

  async function finishLeave(
    household: Household,
    successor?: string,
    keepBalance = false,
  ) {
    setError("");
    setStatus("");
    try {
      setWorking(true);
      if (demo) {
        // The demo has only you, so once you leave the household is gone
        // from everything you can see, whoever takes over.
        demoStore.households = demoStore.households.filter(
          (h) => h.id !== household.id,
        );
        demoStore.members = demoStore.members.filter(
          (m) => m.household_id !== household.id,
        );
        await demoReleaseAccounts(household.id);
      } else if (onLeaveHousehold) {
        await onLeaveHousehold(household.id, successor, keepBalance);
      }
      setHouseholds((prev) => prev.filter((h) => h.id !== household.id));
      setMembers((prev) => prev.filter((m) => m.household_id !== household.id));
      if (demo) {
        setHouseholds(
          [...demoStore.households].filter((h) => h.id !== household.id),
        );
      }
      setLeavingId(null);
      await onReloadLedger?.();
      setStatus(`${uiText("Left household")} "${household.name}".`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  function handleDeleteHousehold(household: Household) {
    setError("");
    setStatus("");
    setDeleteName("");
    setDeletingId(household.id);
  }

  // A copy of the household's members, shared expenses and settle-ups.
  function exportHousehold(household: Household) {
    const csv = householdToCsv({
      household,
      members,
      expenses: shared?.expenses ?? [],
      settlements: shared?.settlements ?? [],
      label: (uid) => {
        const m = members.find(
          (x) => x.household_id === household.id && x.user_id === uid,
        );
        return m ? memberLabel(m) : uiText("A former member");
      },
    });
    const safeName = household.name.replace(/[^\p{L}\p{N}]+/gu, "-") || "household";
    downloadBlob(csv, `${safeName}-household.csv`, "text/csv;charset=utf-8");
  }

  async function finishDeleteHousehold(household: Household) {
    setError("");
    setStatus("");
    try {
      setWorking(true);
      let deleted = true;
      if (demo) {
        demoStore.households = demoStore.households.filter(
          (h) => h.id !== household.id,
        );
        demoStore.members = demoStore.members.filter(
          (m) => m.household_id !== household.id,
        );
        await demoReleaseAccounts(household.id);
      } else if (onDeleteHousehold) {
        const res = await onDeleteHousehold(household.id, deleteName);
        deleted = res.deleted;
        if (!deleted) {
          const names = res.waitingFor.map((uid) => {
            const m = members.find(
              (x) => x.household_id === household.id && x.user_id === uid,
            );
            return m ? memberLabel(m) : uiText("another owner");
          });
          setStatus(
            `${uiText("Your request is saved. The household is deleted once every owner agrees. Waiting for")}: ${names.join(", ")}.`,
          );
        }
      }
      setDeletingId(null);
      setDeleteName("");
      if (deleted) {
        setHouseholds((prev) => prev.filter((h) => h.id !== household.id));
        setMembers((prev) => prev.filter((m) => m.household_id !== household.id));
        await onReloadLedger?.();
        setStatus(`${uiText("Deleted household")} "${household.name}".`);
      }
      await refreshDeleteRequests();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function cancelDeleteRequest(household: Household) {
    if (!onCancelDelete) return;
    setError("");
    try {
      await onCancelDelete(household.id);
      await refreshDeleteRequests();
      setStatus(uiText("Your request to delete the household is cancelled."));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  async function handleSetRole(member: HouseholdMember, role: HouseholdRole) {
    setError("");
    setStatus("");
    if (!canChangeRole(members, member, role)) {
      if (member.role !== role) {
        setError(uiText("Make someone else an owner first."));
      }
      return;
    }
    try {
      setWorking(true);
      if (demo) {
        demoStore.members = demoStore.members.map((m) =>
          m.id === member.id ? { ...m, role } : m,
        );
        setMembers([...demoStore.members]);
      } else if (onSetMemberRole) {
        const updated = await onSetMemberRole(member.id, role);
        setMembers((prev) =>
          prev.map((m) => (m.id === updated.id ? updated : m)),
        );
      }
      setStatus(uiText("Role updated."));
    } catch (err) {
      setError(errorMessage(err));
      await refreshAfterChange().catch(() => undefined);
    } finally {
      setWorking(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    setError("");
    setStatus("");
    const target = members.find((m) => m.id === memberId);
    let keepBalance = false;
    if (target && target.status === "active") {
      const open = await openBalance(target.household_id, target.user_id);
      if (open.length) {
        const ok = await confirmDialog({
          title: uiText("This member still has an open balance"),
          message: `${balanceSentence(open, memberLabel(target))} ${uiText(
            "Settle up first, or remove them now and keep the balance on record so it can still be settled.",
          )}`,
          confirmLabel: uiText("Remove and keep the balance"),
          tone: "danger",
        });
        if (!ok) return;
        keepBalance = true;
      }
    }
    try {
      setWorking(true);
      if (demo) {
        demoStore.members = demoStore.members.filter((m) => m.id !== memberId);
        setMembers([...demoStore.members]);
      } else if (onRemoveMember) {
        await onRemoveMember(memberId, keepBalance);
        setMembers((prev) => prev.filter((m) => m.id !== memberId));
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function handleCopyCode(id: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      setStatus(`Invite code: ${code}`);
    }
  }

  async function toggleAccount(account: Account, householdId: string) {
    setError("");
    setStatus("");
    try {
      setWorking(true);
      const next = account.household_id === householdId ? null : householdId;
      await onToggleAccountShare(account.id, next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function giveAccount(account: Account, household: Household) {
    if (!onGiveAccountToHousehold) return;
    setError("");
    setStatus("");
    const ok = await confirmDialog({
      title: uiText("Give this account to the household?"),
      message: uiText(
        "The household will own it: it stays with the household if you leave, and only an owner can give it back to you.",
      ),
      confirmLabel: uiText("Give to household"),
    });
    if (!ok) return;
    try {
      setWorking(true);
      await onGiveAccountToHousehold(account.id);
      setStatus(`${account.name} → ${household.name}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  async function toggleBudget(budget: Budget, householdId: string) {
    if (!onToggleBudgetShare) return;
    setError("");
    setStatus("");
    try {
      setWorking(true);
      const next = budget.household_id === householdId ? null : householdId;
      await onToggleBudgetShare(budget.id, next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setWorking(false);
    }
  }

  // Role changes and owner/email invites need the household roles migration.
  const canSetRoles = demo || Boolean(onSetMemberRole);

  function memberLabel(m: HouseholdMember): string {
    if (m.user_id === effectiveUserId) {
      return `${m.member_email || effectiveEmail || uiText("You")} (${uiText("you")})`;
    }
    return (
      m.member_email || `${uiText("Member")} ${m.user_id?.slice(0, 6) ?? ""}`
    );
  }

  function planLeaveCandidates(householdId: string): HouseholdMember[] {
    const plan = planLeave(members, householdId, effectiveUserId);
    return plan.kind === "needs-successor" ? plan.candidates : [];
  }

  function inviteNote(inv: HouseholdMember) {
    const days = inviteDaysLeft(inv);
    const parts: string[] = [];
    if (inv.invite_email) parts.push(`${uiText("For")} ${inv.invite_email}`);
    if (days === 0) parts.push(uiText("Expired"));
    else if (days === 1) parts.push(uiText("Expires in 1 day"));
    else if (days !== null)
      parts.push(`${uiText("Expires in")} ${days} ${uiText("days")}`);
    if (!parts.length) return null;
    return (
      <span
        className={`household-invite-expiry${days === 0 ? " is-expired" : ""}`}
      >
        {parts.join(" · ")}
      </span>
    );
  }

  return (
    <section
      className="household-settings"
      aria-labelledby={
        !section || households.length === 0
          ? "household-settings-title"
          : undefined
      }
      aria-label={
        section && households.length > 0 ? uiText("Household") : undefined
      }
    >
      {(!section || households.length === 0) && (
        <div className="household-head">
          <div>
            <h3
              id="household-settings-title"
              className={section ? "sr-only" : undefined}
            >
              <Users size={15} /> {uiText("Household sharing")}{" "}
            </h3>
            {(!section || households.length === 0) && (
              <p className="muted small">
                {" "}
                {uiText(
                  "Share selected accounts and budgets with a partner or family while keeping your other accounts private.",
                )}{" "}
              </p>
            )}
          </div>
        </div>
      )}

      {!supported && (
        <p className="muted small">
          {" "}
          {uiText(
            "Household sharing isn't installed on the server yet. Apply the latest server migrations to enable it.",
          )}{" "}
        </p>
      )}

      {error && (
        <p className="error-text small" role="alert">
          {error}
        </p>
      )}
      {status && (
        <p className="muted small" role="status">
          {status}
        </p>
      )}

      {supported &&
        households.map((hh) => {
          const hhMembers = householdMembersFor(members, hh.id);
          const myRole = userRoleInHousehold(
            members,
            hh.id,
            effectiveUserId,
            hh.owner_id,
          );
          const isOwner = myRole === "owner";
          const canShare = myRole === "owner" || myRole === "editor";
          const activeMembers = hhMembers.filter((m) => m.status === "active");
          // Invite codes grant a role, so only owners see them (the server
          // hides pending invites from everyone else too).
          const pendingInvites = isOwner
            ? hhMembers.filter((m) => m.status === "pending" && m.invite_code)
            : [];

          return (
            <div className="household-card" key={hh.id}>
              <div className="household-card-head">
                <div className="household-card-title">
                  <span>{hh.name}</span>
                  {myRole && (
                    <span className="household-role-badge">
                      {HOUSEHOLD_ROLE_LABELS[myRole]}
                    </span>
                  )}
                </div>
                {show("members") && (
                  <div className="household-card-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={disabled || leavingId === hh.id}
                      onClick={() => startLeave(hh)}
                    >
                      <LogOut size={14} /> {uiText("Leave household")}
                    </button>
                    {isOwner && (demo || onDeleteHousehold) && (
                      <button
                        type="button"
                        className="secondary danger"
                        disabled={disabled}
                        onClick={() => handleDeleteHousehold(hh)}
                      >
                        <Trash2 size={14} /> {uiText("Delete household")}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {show("members") &&
                deleteRequests.some((r) => r.household_id === hh.id) && (
                  <div className="household-leave-panel" role="status">
                    <p className="muted small">
                      {deleteRequests
                        .filter((r) => r.household_id === hh.id)
                        .map((r) => {
                          const m = hhMembers.find((x) => x.user_id === r.user_id);
                          return r.user_id === effectiveUserId
                            ? uiText("You")
                            : m
                              ? memberLabel(m)
                              : uiText("An owner");
                        })
                        .join(", ")}{" "}
                      {uiText(
                        "asked to delete this household. It is deleted once every owner agrees, within 7 days.",
                      )}
                    </p>
                    {onCancelDelete &&
                      deleteRequests.some(
                        (r) =>
                          r.household_id === hh.id && r.user_id === effectiveUserId,
                      ) && (
                        <div className="household-card-actions">
                          <button
                            type="button"
                            className="secondary"
                            disabled={disabled}
                            onClick={() => void cancelDeleteRequest(hh)}
                          >
                            {uiText("Cancel my request")}
                          </button>
                        </div>
                      )}
                  </div>
                )}

              {show("members") && deletingId === hh.id && (
                <div
                  className="household-leave-panel"
                  role="group"
                  aria-label={uiText("Delete household")}
                >
                  <p>
                    <strong>{uiText("Delete this household for everyone?")}</strong>
                  </p>
                  <p className="muted small">
                    {uiText(
                      "Every member loses it. Shared accounts and budgets go back to the people who shared them. This can't be undone.",
                    )}
                  </p>
                  {activeMembers.filter(
                    (m) => m.role === "owner" && m.user_id !== effectiveUserId,
                  ).length > 0 && (
                    <p className="muted small">
                      {uiText(
                        "This household has other owners. It is deleted only once every owner asks.",
                      )}
                    </p>
                  )}
                  <div className="household-card-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={disabled || !sharedReady}
                      onClick={() => exportHousehold(hh)}
                    >
                      {uiText("Download a copy first (CSV)")}
                    </button>
                  </div>
                  <label>
                    {uiText("Type the household's name to confirm")}
                    <input
                      value={deleteName}
                      disabled={disabled}
                      autoComplete="off"
                      onChange={(e) => setDeleteName(e.target.value)}
                    />
                  </label>
                  <div className="household-card-actions">
                    <button
                      type="button"
                      className="primary danger"
                      disabled={
                        disabled ||
                        deleteName.trim().toLowerCase() !==
                          hh.name.trim().toLowerCase()
                      }
                      onClick={() => void finishDeleteHousehold(hh)}
                    >
                      {uiText("Delete household")}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={working}
                      onClick={() => {
                        setDeletingId(null);
                        setDeleteName("");
                      }}
                    >
                      {uiText("Cancel")}
                    </button>
                  </div>
                </div>
              )}

              {show("members") && leavingId === hh.id && (
                <div
                  className="household-leave-panel"
                  role="group"
                  aria-label={uiText("Leave household")}
                >
                  <p>
                    <strong>{uiText("Choose who takes over as owner")}</strong>
                  </p>
                  <p className="muted small">
                    {uiText(
                      "You're the only owner. The household, its members and everything shared by others stay. Accounts and budgets you shared become private again.",
                    )}
                  </p>
                  <select
                    aria-label={uiText("New owner")}
                    value={successorId}
                    disabled={disabled}
                    onChange={(e) => setSuccessorId(e.target.value)}
                  >
                    {planLeaveCandidates(hh.id).map((m) => (
                      <option key={m.id} value={m.id}>
                        {memberLabel(m)} ·{" "}
                        {uiText(HOUSEHOLD_ROLE_LABELS[m.role])}
                      </option>
                    ))}
                  </select>
                  <div className="household-card-actions">
                    <button
                      type="button"
                      className="primary"
                      disabled={disabled || !successorId}
                      onClick={() => leaveWithSuccessor(hh, successorId)}
                    >
                      {uiText("Make owner and leave")}
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={working}
                      onClick={() => setLeavingId(null)}
                    >
                      {uiText("Cancel")}
                    </button>
                  </div>
                </div>
              )}

              {show("members") && (
                <div>
                  <div className="household-section-label">
                    {uiText("Members")}
                  </div>
                  <div className="household-list">
                    {activeMembers.map((m) => (
                      <div className="household-member-row" key={m.id}>
                        <div className="household-member-info">
                          <span className="household-member-name">
                            {memberLabel(m)}
                          </span>
                          {!(isOwner && canSetRoles) && (
                            <span className="household-role-badge">
                              {uiText(HOUSEHOLD_ROLE_LABELS[m.role])}
                            </span>
                          )}
                        </div>
                        <div className="household-member-actions">
                          {isOwner && canSetRoles && (
                            <select
                              className="household-role-select"
                              aria-label={`${uiText("Role for")} ${memberLabel(m)}`}
                              value={m.role}
                              disabled={disabled}
                              onChange={(e) =>
                                handleSetRole(
                                  m,
                                  e.target.value as HouseholdRole,
                                )
                              }
                            >
                              <option value="owner">{uiText("Owner")}</option>
                              <option value="editor">{uiText("Editor")}</option>
                              <option value="viewer">{uiText("Viewer")}</option>
                            </select>
                          )}
                          {isOwner && m.user_id !== effectiveUserId && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={uiText("Remove member")}
                              disabled={disabled}
                              onClick={() => handleRemoveMember(m.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                    {pendingInvites.map((inv) => (
                      <div className="household-member-row" key={inv.id}>
                        <div className="household-member-info">
                          <span className="household-invite-code">
                            {inv.invite_code}
                          </span>
                          <span className="household-role-badge is-pending">
                            {" "}
                            {uiText("Pending ·")}{" "}
                            {uiText(HOUSEHOLD_ROLE_LABELS[inv.role])}
                          </span>
                          {inviteNote(inv)}
                        </div>
                        <div className="household-member-actions">
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Copy invite code ${inv.invite_code}`}
                            onClick={() =>
                              handleCopyCode(inv.id, inv.invite_code!)
                            }
                          >
                            {copiedId === inv.id ? (
                              <Check size={14} />
                            ) : (
                              <Copy size={14} />
                            )}
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={uiText("Revoke invite")}
                              disabled={disabled}
                              onClick={() => handleRemoveMember(inv.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {show("members") && isOwner && (
                <div className="household-inline-form">
                  <select
                    aria-label={uiText("Invite role")}
                    value={inviteRole}
                    disabled={disabled}
                    onChange={(e) =>
                      setInviteRole(e.target.value as HouseholdRole)
                    }
                  >
                    {(demo || canSetRoles) && (
                      <option value="owner">
                        {uiText("Owner (full control)")}
                      </option>
                    )}
                    <option value="editor">
                      {uiText("Editor (can add/edit)")}
                    </option>
                    <option value="viewer">
                      {uiText("Viewer (read-only)")}
                    </option>
                  </select>
                  {(demo || canSetRoles) && (
                    <input
                      type="email"
                      placeholder={uiText("Their email (optional)")}
                      aria-label={uiText("Only this email can use the invite")}
                      value={inviteEmail}
                      disabled={disabled}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={disabled}
                    onClick={() => handleGenerateInvite(hh.id)}
                  >
                    <UserPlus size={14} /> {uiText("Generate invite code")}{" "}
                  </button>
                </div>
              )}

              {show("members") &&
                isOwner &&
                (demo || onSetHouseholdCurrency) && (
                  <HouseholdCurrency
                    currency={hh.currency ?? mainCurrency()}
                    disabled={disabled}
                    onChange={async (next, rate) => {
                      if (demo) {
                        demoSetCurrency(hh.id, next);
                        return;
                      }
                      const updated = await onSetHouseholdCurrency!(
                        hh.id,
                        hh.currency ?? mainCurrency(),
                        next,
                        rate,
                      );
                      setHouseholds((list) =>
                        list.map((h) =>
                          h.id === hh.id ? { ...h, ...updated } : h,
                        ),
                      );
                      if (shared) await refreshShared();
                    }}
                  />
                )}

              {show("expenses") && !shared && section === "expenses" && (
                <p className="muted small">
                  {demo
                    ? uiText(
                        "The demo has no server, so shared expenses only show for the sample household.",
                      )
                    : uiText(
                        "Shared expenses need the latest server update before they show here.",
                      )}
                </p>
              )}
              {show("expenses") && shared && (
                <SharedExpensesPanel
                  household={hh}
                  members={activeMembers}
                  userId={effectiveUserId}
                  accounts={accounts}
                  categories={categories}
                  expenses={shared.expenses}
                  settlements={shared.settlements}
                  loadBalances={onLoadBalances}
                  canEdit={canShare}
                  isOwner={isOwner}
                  disabled={disabled}
                  memberLabel={(uid) => {
                    const m = activeMembers.find((x) => x.user_id === uid);
                    if (m) return memberLabel(m);
                    const left = shared.departures?.find(
                      (d) => d.household_id === hh.id && d.user_id === uid,
                    );
                    return left?.member_email
                      ? `${left.member_email} (${uiText("left")})`
                      : uiText("A former member");
                  }}
                  onSettle={
                    demo
                      ? demoSettle
                      : onSettle
                      ? async (input) => {
                          await onSettle(input);
                          await refreshShared();
                          await onReloadLedger?.();
                        }
                      : undefined
                  }
                  onDeleteSettlement={
                    demo
                      ? demoDeleteSettlement
                      : onDeleteSettlement
                      ? async (id, removeTransfer) => {
                          setError("");
                          try {
                            await onDeleteSettlement(id, removeTransfer);
                            await refreshShared();
                            await onReloadLedger?.();
                          } catch (e) {
                            setError(errorMessage(e));
                          }
                        }
                      : undefined
                  }
                  onSetExpenseShares={
                    demo
                      ? demoSetExpenseShares
                      : onSetExpenseShares
                      ? async (expenseId, shares) => {
                          await onSetExpenseShares(expenseId, shares);
                          await refreshShared();
                        }
                      : undefined
                  }
                  onSetSettleMode={
                    demo
                      ? async (mode) => demoSetSettleMode(hh.id, mode)
                      : onSetSettleMode
                      ? async (mode) => {
                          setError("");
                          try {
                            const updated = await onSetSettleMode(hh.id, mode);
                            setHouseholds((list) =>
                              list.map((h) =>
                                h.id === hh.id ? { ...h, ...updated } : h,
                              ),
                            );
                          } catch (e) {
                            setError(errorMessage(e));
                          }
                        }
                      : undefined
                  }
                />
              )}
              {show("expenses") && shared && activityLoader && (
                <HouseholdActivityFeed
                  householdId={hh.id}
                  householdName={hh.name}
                  selfId={effectiveUserId}
                  onLoad={activityLoader}
                  refreshKey={activityKey}
                  liveSettlementIds={liveSettlementIds}
                  memberLabel={(uid) => {
                    const m = activeMembers.find((x) => x.user_id === uid);
                    return m ? memberLabel(m) : uiText("A former member");
                  }}
                />
              )}

              {show("expenses") && shared && (
                <HouseholdMonthClosePanel
                  household={hh}
                  memberIds={activeMembers
                    .map((m) => m.user_id)
                    .filter((id): id is string => !!id)}
                  userId={effectiveUserId}
                  expenses={shared.expenses}
                  settlements={shared.settlements}
                  budgets={budgets}
                  categories={categories}
                  memberLabel={(uid) => {
                    const m = activeMembers.find((x) => x.user_id === uid);
                    return m ? memberLabel(m) : uiText("A former member");
                  }}
                />
              )}

              {section &&
                section !== "members" &&
                section !== "expenses" &&
                !canShare && (
                  <p className="muted small">
                    {uiText(
                      "Only owners and editors can change what's shared.",
                    )}
                  </p>
                )}
              {show("accounts") && canShare && onCreateAccount && (
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled}
                  onClick={() => onCreateAccount({ id: hh.id, name: hh.name })}
                >
                  {uiText("Create household account")}
                </button>
              )}
              {show("accounts") && canShare && accounts.length > 0 && (
                <div>
                  <div className="household-section-label">
                    {uiText("Shared from a personal workspace")}
                  </div>
                  <div className="household-share-list">
                    {accounts
                      .filter(
                        (a) => !a.household_id || a.household_id === hh.id,
                      )
                      .map((a) => {
                        const isShared = a.household_id === hh.id;
                        const label = (
                          <span>
                            {a.emoji ? `${a.emoji} ` : ""}
                            {a.name}
                          </span>
                        );
                        // Household-owned, or shared by someone else: not ours to toggle.
                        const notMine =
                          a.household_owned ||
                          (!demo && a.user_id && a.user_id !== effectiveUserId);
                        if (isShared && notMine) {
                          return (
                            <div className="household-share-item" key={a.id}>
                              {label}
                              <span className="shared-badge">
                                {a.household_owned
                                  ? `${uiText("Household account")} · ${uiText("Owned by this household")}`
                                  : uiText("Shared from a personal workspace")}
                              </span>
                            </div>
                          );
                        }
                        return (
                          <div className="household-share-item" key={a.id}>
                            <label>
                              <input
                                type="checkbox"
                                checked={isShared}
                                disabled={disabled}
                                onChange={() => toggleAccount(a, hh.id)}
                              />
                              {label}
                            </label>
                            {isShared && onGiveAccountToHousehold && (
                              <button
                                type="button"
                                className="text-button"
                                disabled={disabled}
                                onClick={() => giveAccount(a, hh)}
                              >
                                {uiText("Give to household")}
                              </button>
                            )}
                            {isShared && (
                              <span className="shared-badge">
                                {uiText("Shared from a personal workspace")}
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {show("categories") && ownedCategoryBackend && (
                <OwnedHouseholdCategories key={hh.id} backend={ownedCategoryBackend} householdId={hh.id} />
              )}
              {show("categories") &&
                canShare &&
                categories.length > 0 &&
                onToggleCategoryShare && (
                  <div>
                    <div className="household-section-label">
                      {uiText("Shared categories")}
                    </div>
                    <p className="muted small">
                      {uiText("Shared from a personal workspace")} —{" "}
                      {uiText(
                        "Existing personal categories shared into this household remain owned by the member who shared them.",
                      )}
                    </p>
                    <div className="household-share-list">
                      {categories
                        .filter(
                          (c) =>
                            !c.household_owned &&
                            (!c.user_id || c.user_id === effectiveUserId) &&
                            (!c.household_id || c.household_id === hh.id),
                        )
                        .map((c) => (
                          <label className="household-share-item" key={c.id}>
                            <input
                              type="checkbox"
                              checked={c.household_id === hh.id}
                              disabled={disabled}
                              onChange={async () => {
                                setWorking(true);
                                setError("");
                                try {
                                  await onToggleCategoryShare(
                                    c.id,
                                    c.household_id === hh.id ? null : hh.id,
                                  );
                                } catch (err) {
                                  setError(errorMessage(err));
                                } finally {
                                  setWorking(false);
                                }
                              }}
                            />
                            <span>
                              {c.emoji} {c.name}
                            </span>
                          </label>
                        ))}
                    </div>
                  </div>
                )}
              {show("budgets") && onOpenBudgets && (
                <div className="household-budget-lead">
                  <p className="muted small">
                    {uiText("The household's own budgets, with what's been spent this month, are on the Budgets page for this household.")}
                  </p>
                  <div className="household-card-actions">
                    <button
                      type="button"
                      className="primary"
                      onClick={() => onOpenBudgets(hh.id)}
                    >
                      {uiText("See this household's budgets")}
                    </button>
                  </div>
                </div>
              )}
              {show("budgets") &&
                canShare &&
                budgets.length > 0 &&
                onToggleBudgetShare && (
                  <div>
                    <div className="household-section-label household-subhead">
                      {uiText("Your budgets the household can see")}
                    </div>
                    <div className="household-share-list">
                      {budgets
                        .filter(
                          (b) => !b.household_id || b.household_id === hh.id,
                        )
                        .map((b) => {
                          const isShared = b.household_id === hh.id;
                          const cat = categoryById.get(b.category_id);
                          return (
                            <div className="household-share-item" key={b.id}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={isShared}
                                  disabled={disabled}
                                  onChange={() => toggleBudget(b, hh.id)}
                                />
                                <span>
                                  {cat
                                    ? `${cat.emoji ?? ""} ${cat.name}`
                                    : uiText("Budget")}
                                </span>
                              </label>
                              {isShared && (
                                <span className="shared-badge">
                                  {uiText("Shared")}
                                </span>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
            </div>
          );
        })}

      {supported &&
        (!section || section === "members" || households.length === 0) && (
          <div className="household-forms">
            {households.length === 0 && (
              <form
                className="household-inline-form"
                onSubmit={handleCreateHousehold}
              >
                <input
                  type="text"
                  placeholder={uiText("New household name (e.g. Home)")}
                  aria-label={uiText("New household name")}
                  maxLength={80}
                  value={newName}
                  disabled={disabled}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <button
                  type="submit"
                  className="secondary"
                  disabled={disabled || !newName.trim()}
                >
                  <Plus size={14} /> {uiText("Create household")}{" "}
                </button>
              </form>
            )}
            {demo && households.length === 0 && (
              <div className="household-demo-sample">
                <p className="muted small">
                  {uiText(
                    "Or look around a sample household: you and a partner, a joint account and a few shared expenses.",
                  )}
                </p>
                <button
                  type="button"
                  className="secondary"
                  disabled={disabled}
                  onClick={loadDemoSample}
                >
                  <Users size={14} /> {uiText("Try a sample household")}
                </button>
              </div>
            )}
            <form
              className="household-inline-form"
              onSubmit={handleJoinHousehold}
            >
              <input
                type="text"
                placeholder={uiText("Enter invite code to join")}
                aria-label={uiText("Household invite code")}
                maxLength={32}
                value={joinCode}
                disabled={disabled}
                onChange={(e) => setJoinCode(e.target.value)}
              />
              <button
                type="submit"
                className="secondary"
                disabled={disabled || !joinCode.trim()}
              >
                {" "}
                {uiText("Join household")}{" "}
              </button>
            </form>
          </div>
        )}
    </section>
  );
}
