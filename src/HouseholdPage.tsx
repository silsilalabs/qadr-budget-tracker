import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { backend, type Session } from "./client";
import { HouseholdSettings, type HouseholdSection } from "./HouseholdSettings";
import { HOUSEHOLD_PAGES } from "./householdPages";
import { translateText as uiText, useLocale, type TranslationKey } from "./i18n";
import { withDemoHouseholdLedger, withoutDemoHousehold } from "./demoHousehold";
import { today, type Category, type HouseholdSettleMode, type Ledger } from "./domain";
import type { OwnedCategoryBackend } from "./OwnedHouseholdCategories";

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
  onSettleUpsChanged,
}: {
  /**
   * After a settle-up is added or removed, or a household's settle mode
   * changes, so the transfer form and Activity badges stay current.
   */
  onSettleUpsChanged?: (modeChange?: { householdId: string; mode: HouseholdSettleMode }) => void;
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
  // The demo keeps household-owned categories in its ledger. The callbacks
  // read the latest ledger through refs so the backend stays the same object.
  const ledgerRef = useRef(ledger);
  ledgerRef.current = ledger;
  const setLedgerRef = useRef(setLedger);
  setLedgerRef.current = setLedger;
  const demoOwnedCategories = useMemo<OwnedCategoryBackend>(
    () => ({
      loadOwnedCategories: async (householdId) => ({
        enabled: true,
        can_write: true,
        can_assign_expenses: true,
        can_attribute_personal_expenses: true,
        categories: ledgerRef.current.categories
          .filter((c) => c.household_owned && c.household_id === householdId)
          .sort((a, b) => a.name.localeCompare(b.name)),
      }),
      saveOwnedCategory: async (householdId, name, id) => {
        const current = ledgerRef.current;
        const existing = id
          ? current.categories.find((c) => c.id === id)
          : undefined;
        const saved: Category = existing
          ? { ...existing, name }
          : {
              id: `demo-home-category-${Date.now()}`,
              name,
              description: "",
              color: "#7c8a9a",
              household_id: householdId,
              household_owned: true,
            };
        setLedgerRef.current({
          ...current,
          categories: existing
            ? current.categories.map((c) => (c.id === saved.id ? saved : c))
            : [...current.categories, saved],
        });
        return saved;
      },
    }),
    [],
  );
  // The reads HouseholdSettings runs in effects. They have to keep the same
  // identity across renders: a new function on every render made it reload
  // the households (greying out the whole page while it loaded), the shared
  // expenses, the activity feed and the balances each time anything above it
  // re-rendered, which the offline sync status now does several times per sync.
  const live = !demo && !!backend;
  // The offline layer answers a read from the device first and checks the
  // server behind it. When the server's answer differs it reports a change:
  // new loaders then make HouseholdSettings read again, once per real change.
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    const engine = live
      ? (backend as { offline?: { onChange: (l: () => void) => () => void } }).offline
      : undefined;
    if (!engine) return;
    return engine.onChange(() => setChanges((n) => n + 1));
  }, [live]);
  const loaders = useMemo(
    () => ({
      onLoadHouseholds: live ? () => backend!.loadHouseholds() : undefined,
      onLoadDeleteRequests:
        live && backend?.loadHouseholdDeleteRequests
          ? () => backend!.loadHouseholdDeleteRequests!()
          : undefined,
      onLoadSharedExpenses:
        live && backend?.loadSharedExpenses
          ? () => backend!.loadSharedExpenses!()
          : undefined,
      onLoadBalances:
        live && backend?.loadHouseholdBalances
          ? (id: string) => backend!.loadHouseholdBalances!(id)
          : undefined,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, changes],
  );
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
          ownedCategoryBackend={
            demo
              ? demoOwnedCategories
              : backend?.loadOwnedCategories
                ? backend
                : undefined
          }
          busy={busy}
          onLoadHouseholds={loaders.onLoadHouseholds}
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
          onLoadDeleteRequests={loaders.onLoadDeleteRequests}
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
              ? () => setLedger(withDemoHouseholdLedger(ledger, today()))
              : undefined
          }
          onDemoHouseholdGone={
            demo
              ? (householdId) =>
                  setLedger(withoutDemoHousehold(ledgerRef.current, householdId))
              : undefined
          }
          onLoadSharedExpenses={loaders.onLoadSharedExpenses}
          onLoadBalances={loaders.onLoadBalances}
          onLoadActivity={
            !demo && backend?.loadHouseholdActivity
              ? loadActivity
              : undefined
          }
          onSettle={
            !demo && backend?.settleHousehold
              ? async (input) => {
                  await backend!.settleHousehold!(input);
                  onSettleUpsChanged?.();
                }
              : undefined
          }
          onDeleteSettlement={
            !demo && backend?.deleteHouseholdSettlement
              ? async (id, removeTransfer) => {
                  await backend!.deleteHouseholdSettlement!(id, removeTransfer);
                  onSettleUpsChanged?.();
                }
              : undefined
          }
          onSetExpenseShares={
            !demo && backend?.setHouseholdExpenseShares
              ? (expenseId, shares) =>
                  backend!.setHouseholdExpenseShares!(expenseId, shares)
              : undefined
          }
          onSetHouseholdCurrency={
            !demo && backend?.setHouseholdCurrency
              ? async (id, from, to, rate) => {
                  const updated = await backend!.setHouseholdCurrency!(id, from, to, rate);
                  await load();
                  return updated;
                }
              : undefined
          }
          onSetSettleMode={
            !demo && backend?.setHouseholdSettleMode
              ? async (id, mode) => {
                  const updated = await backend!.setHouseholdSettleMode!(id, mode);
                  onSettleUpsChanged?.({ householdId: id, mode });
                  return updated;
                }
              : undefined
          }
        />
      </div>
    </section>
  );
}
