import { useCallback, useEffect, useState } from "react";
import { backend, type Session } from "./client";
import { HouseholdSettings, type HouseholdSection } from "./HouseholdSettings";
import { HOUSEHOLD_PAGES } from "./householdPages";
import { translateText as uiText, useLocale, type TranslationKey } from "./i18n";
import { demoJointAccount } from "./household";
import { today, type Category, type Ledger } from "./domain";

export { HOUSEHOLD_PAGES, householdSectionFor } from "./householdPages";

// Below this width the sidebar is hidden (styles/mobile.css), so the one
// Household entry in the mobile menu has to show every part.
const NARROW = "(max-width: 780px)";

function useNarrow() {
  const [narrow, setNarrow] = useState(
    () =>
      typeof window !== "undefined" && !!window.matchMedia?.(NARROW).matches,
  );
  useEffect(() => {
    const media = window.matchMedia?.(NARROW);
    if (!media) return;
    const update = () => setNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
}

export function HouseholdPage({
  section,
  demo,
  session,
  ledger,
  displayCategories,
  setLedger,
  busy,
  load,
  onCreateAccount,
  onOpenBudgets,
  onNavigate,
}: {
  /** Opens another tab of the Household page. */
  onNavigate?: (page: string) => void;
  /** Unset shows every part (the mobile app has one Household page). */
  section?: HouseholdSection;
  /** Opens the Budgets page showing this household's budgets. */
  onOpenBudgets?: (householdId: string) => void;
  demo: boolean;
  session: Session | null;
  ledger: Ledger;
  displayCategories?: Category[];
  setLedger: (l: Ledger) => void;
  busy?: boolean;
  load: () => Promise<void>;
  onCreateAccount: (home: { id: string; name: string }) => void;
}) {
  const narrow = useNarrow();
  // Stable, so the activity feed doesn't reload on every render.
  const loadActivity = useCallback(
    (householdId: string) => backend!.loadHouseholdActivity!(householdId),
    [],
  );
  const { t } = useLocale();
  const showTabs = !narrow && !!section && !!onNavigate;
  return (
    <section className="panel household-page">
      {showTabs && (
        <div className="panel-inset household-tabs">
          <nav className="segmented" aria-label={uiText("Household sections")}>
            {HOUSEHOLD_PAGES.map((p) => (
              <button
                type="button"
                key={p.name}
                className={`segmented-btn ${p.section === section ? "active" : ""}`}
                aria-current={p.section === section ? "page" : undefined}
                onClick={() => onNavigate!(p.name)}
              >
                {p.name === "Household"
                  ? t("web.sharedExpenses")
                  : t(`nav.${p.name}` as TranslationKey)}
              </button>
            ))}
          </nav>
        </div>
      )}
      <div className="panel-body">
        <HouseholdSettings
          section={narrow ? undefined : section}
          onOpenBudgets={onOpenBudgets}
          demo={demo}
          userId={session?.user.id}
          userEmail={session?.user.email}
          accounts={ledger.accounts}
          budgets={ledger.budgets ?? []}
          categories={displayCategories ?? ledger.categories}
          ownedCategoryBackend={!demo && backend?.loadOwnedCategories ? backend : undefined}
          busy={busy}
          onLoadHouseholds={
            !demo && backend ? () => backend!.loadHouseholds() : undefined
          }
          onCreateHousehold={
            !demo && backend
              ? (name) => backend!.createHousehold(name)
              : undefined
          }
          onCreateInvite={
            !demo && backend
              ? (householdId, role, inviteEmail) =>
                  backend!.createHouseholdInvite(householdId, role, inviteEmail)
              : undefined
          }
          onJoinHousehold={
            !demo && backend
              ? (code) => backend!.joinHouseholdByCode(code)
              : undefined
          }
          onLeaveHousehold={
            !demo && backend
              ? (householdId, successorMemberId, keepBalance) =>
                  backend!.leaveHousehold(
                    householdId,
                    successorMemberId,
                    keepBalance,
                  )
              : undefined
          }
          onDeleteHousehold={
            !demo && backend
              ? async (householdId, confirmName) => {
                  if (backend!.deleteHousehold) {
                    return backend!.deleteHousehold(householdId, confirmName);
                  }
                  await backend!.remove("households", householdId);
                  return { deleted: true, waitingFor: [] };
                }
              : undefined
          }
          onLoadDeleteRequests={
            !demo && backend?.loadHouseholdDeleteRequests
              ? () => backend!.loadHouseholdDeleteRequests!()
              : undefined
          }
          onCancelDelete={
            !demo && backend?.cancelHouseholdDelete
              ? (householdId) => backend!.cancelHouseholdDelete!(householdId)
              : undefined
          }
          onSetMemberRole={
            !demo && backend?.setHouseholdMemberRole
              ? (memberId, role) =>
                  backend!.setHouseholdMemberRole!(memberId, role)
              : undefined
          }
          onRemoveMember={
            !demo && backend
              ? (memberId, keepBalance) =>
                  backend!.removeHouseholdMember(memberId, keepBalance)
              : undefined
          }
          onToggleCategoryShare={async (id, household_id) => {
            if (demo) {
              setLedger({
                ...ledger,
                categories: ledger.categories.map((c) =>
                  c.id === id ? { ...c, household_id } : c,
                ),
              });
              return;
            }
            if (!backend) return;
            await backend.save("categories", { household_id }, id);
            await load();
          }}
          onCreateAccount={demo || backend?.kind === "supabase" ? onCreateAccount : undefined}
          onToggleAccountShare={async (accountId, householdId) => {
            if (demo) {
              setLedger({
                ...ledger,
                accounts: ledger.accounts.map((a) =>
                  a.id === accountId ? { ...a, household_id: householdId } : a,
                ),
              });
              return;
            }
            if (!backend) return;
            await backend.shareAccountWithHousehold(accountId, householdId);
            await load();
          }}
          onGiveAccountToHousehold={
            demo
              ? async (accountId) =>
                  setLedger({
                    ...ledger,
                    accounts: ledger.accounts.map((a) =>
                      a.id === accountId ? { ...a, household_owned: true } : a,
                    ),
                  })
              : backend?.giveAccountToHousehold
                ? async (accountId) => {
                    await backend!.giveAccountToHousehold!(accountId);
                    await load();
                  }
                : undefined
          }
          onToggleBudgetShare={async (budgetId, householdId) => {
            if (demo) {
              setLedger({
                ...ledger,
                budgets: (ledger.budgets ?? []).map((b) =>
                  b.id === budgetId ? { ...b, household_id: householdId } : b,
                ),
              });
              return;
            }
            if (!backend) return;
            await backend.shareBudgetWithHousehold(budgetId, householdId);
            await load();
          }}
          onReloadLedger={!demo && backend ? load : undefined}
          onDemoSample={
            demo
              ? () => {
                  const { account, transactions } = demoJointAccount(today());
                  if (ledger.accounts.some((a) => a.id === account.id)) return;
                  setLedger({
                    ...ledger,
                    accounts: [...ledger.accounts, account],
                    transactions: [...ledger.transactions, ...transactions],
                  });
                }
              : undefined
          }
          onLoadSharedExpenses={
            !demo && backend?.loadSharedExpenses
              ? () => backend!.loadSharedExpenses!()
              : undefined
          }
          onLoadBalances={
            !demo && backend?.loadHouseholdBalances
              ? (id) => backend!.loadHouseholdBalances!(id)
              : undefined
          }
          onLoadActivity={
            !demo && backend?.loadHouseholdActivity
              ? loadActivity
              : undefined
          }
          onSettle={
            !demo && backend?.settleHousehold
              ? async (input) => {
                  await backend!.settleHousehold!(input);
                }
              : undefined
          }
          onDeleteSettlement={
            !demo && backend?.deleteHouseholdSettlement
              ? (id, removeTransfer) =>
                  backend!.deleteHouseholdSettlement!(id, removeTransfer)
              : undefined
          }
          onSetExpenseShares={
            !demo && backend?.setHouseholdExpenseShares
              ? (expenseId, shares) =>
                  backend!.setHouseholdExpenseShares!(expenseId, shares)
              : undefined
          }
          onSetSettleMode={
            !demo && backend?.setHouseholdSettleMode
              ? (id, mode) => backend!.setHouseholdSettleMode!(id, mode)
              : undefined
          }
        />
      </div>
    </section>
  );
}
