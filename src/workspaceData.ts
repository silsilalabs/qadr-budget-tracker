import type { QadrBackend } from "./backendTypes.ts";
import type { Ledger } from "./domain.ts";

export const workspaceSections = ["recurring", "goals", "netWorth", "loanPlans"] as const;
export type WorkspaceSection = (typeof workspaceSections)[number];

export const workspaceSectionPage: Record<WorkspaceSection, string> = {
  recurring: "Recurring",
  goals: "Goals",
  netWorth: "Net Worth",
  loanPlans: "Payoff plans",
};

export function workspacePageSections(page: string): readonly WorkspaceSection[] {
  // Loan-linked payment schedules need the payoff-plan association even when
  // the user has never opened Net Worth in this session.
  if (page === "Recurring") return ["recurring", "loanPlans"];
  if (page === "Goals") return ["goals"];
  // The loan planner lets users link or create an existing recurring schedule.
  if (page === "Net Worth") return ["netWorth", "recurring", "loanPlans"];
  return [];
}

/** Never turn a partially hydrated view into a portable backup or a restore base. */
export async function readCompleteWorkspace(
  api: Pick<QadrBackend, "load" | "loadCapturedAlerts" | "loadNetWorthPlanning">,
  stillOwner: () => boolean | Promise<boolean>,
  purpose: "export" | "restore" = "export",
): Promise<Ledger> {
  if (!await stillOwner()) throw new Error("Your session changed. Try again.");
  const [ledger, alerts, planning] = await Promise.all([
    api.load(),
    api.loadCapturedAlerts(),
    api.loadNetWorthPlanning?.(),
  ]);
  if (!await stillOwner()) throw new Error("Your session changed. Try again.");
  // The current portable format has no representation for these records.
  if (purpose === "export" && (planning?.inclusions.length || planning?.loanPlans.length)) {
    throw new Error(
      "Portable backups don’t yet include account inclusion overrides or payoff plans. Use a database backup for this workspace.",
    );
  }
  return {
    ...ledger,
    captured_alerts: alerts.alerts,
    net_worth_account_inclusions: planning?.inclusions ?? ledger.net_worth_account_inclusions,
    loan_payoff_plans: planning?.loanPlans ?? ledger.loan_payoff_plans,
  };
}
