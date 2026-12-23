import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  LogOut,
  MessageSquareText,
  MoreVertical,
  Pause,
  SkipForward,
} from "lucide-react";
import type { BudgetDraft } from "../BudgetsView";
import type {
  Category,
  HouseholdRole,
  Ledger,
  UserSettings,
} from "../domain";
import { defaultUserSettings, reportingCurrency } from "../domain";
import { useLocale } from "../i18n";
const AccountsSetupForm = lazyComponent(() => import("./OnboardingForms").then((m) => m.AccountsSetupForm));
const BasicsSetupForm = lazyComponent(() => import("./OnboardingForms").then((m) => m.BasicsSetupForm));
const BudgetsSetupForm = lazyComponent(() => import("./OnboardingForms").then((m) => m.BudgetsSetupForm));
const CategoriesSetupForm = lazyComponent(() => import("./OnboardingForms").then((m) => m.CategoriesSetupForm));
const FinishSummaryForm = lazyComponent(() => import("./OnboardingForms").then((m) => m.FinishSummaryForm));
import { lazyComponent } from "../lazyComponent";
import {
  completeOnboarding,
  dismissOnboardingTip,
  pauseOnboarding,
  restartOnboarding,
  resumeOnboarding,
  setOnboardingStep,
  shouldAutoStartOnboarding,
  skipOnboarding,
  startOnboarding,
  type ChapterId,
  type OnboardingState,
} from "./onboardingState";
import {
  ALL_TOUR_STEPS,
  getChapterById,
  getVisibleStepsForList,
  getVisibleWalkthroughSteps,
  resolveStepPage,
  resolveStepTarget,
  SHORT_TOURS,
  TOUR_CHAPTERS,
} from "./tours";
import type { ShortTourId, TourContext, TourStep } from "./tourTypes";
import {
  computePopoverLayout,
  SPOTLIGHT_PADDING,
  useTourTarget,
} from "./useTourTarget";
import "./onboarding.css";
import { Button, IconButton } from "@silsilalabs/ui";

type TourMode = "idle" | "welcome" | "walkthrough" | "short_tour";

export interface TourController {
  state: OnboardingState;
  mode: TourMode;
  active: boolean;
  startWalkthrough: () => void;
  resumeWalkthrough: () => void;
  restartWalkthrough: () => void;
  startChapter: (chapterId: ChapterId) => void;
  startShortTour: (tourId: ShortTourId) => void;
  pauseWalkthrough: () => void;
  skipWalkthrough: () => void;
  dismissTip: (tipId: string) => void;
  handleBackPress: () => boolean;
}

const TourReactContext = createContext<TourController | null>(null);

export function useTour(): TourController {
  const ctx = useContext(TourReactContext);
  if (!ctx) {
    throw new Error("useTour must be used inside TourProvider.");
  }
  return ctx;
}

export function TourConsumer({
  children,
}: {
  children: (tour: TourController) => React.ReactNode;
}) {
  return <>{children(useTour())}</>;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    "button:not([disabled])",
    "a[href]",
    "input:not([disabled]):not([type='hidden'])",
    "select:not([disabled])",
    "textarea:not([disabled])",
    "[tabindex]:not([tabindex='-1'])",
  ].join(",");
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getBoundingClientRect().width > 0,
  );
}

export function TourProvider({
  children,
  state,
  onPersistState,
  ledger,
  page,
  apkMobile,
  demo,
  demoNewSwitch,
  locked,
  loading,
  householdRole,
  owner,
  busy,
  hasExternalModalOpen,
  navigatePage,
  onSaveUserSettings,
  onSaveAccount,
  onCreateCategoriesQueued,
  onSaveBudget,
  onOpenSmsAutoCapture,
  onOpenQuickAdd,
  backHandlerRef,
}: {
  children: React.ReactNode;
  state: OnboardingState;
  onPersistState: (next: OnboardingState) => void;
  ledger: Ledger;
  page: string;
  apkMobile: boolean;
  demo: boolean;
  demoNewSwitch: boolean;
  locked: boolean;
  loading: boolean;
  householdRole: HouseholdRole | null;
  owner: string;
  busy: boolean;
  hasExternalModalOpen: boolean;
  navigatePage: (name: string) => void;
  onSaveUserSettings: (next: UserSettings) => Promise<void> | void;
  onSaveAccount: (value: Record<string, unknown>) => Promise<void>;
  onCreateCategoriesQueued: (
    rows: Omit<Category, "id">[],
    label: string,
  ) => Promise<Category[]>;
  onSaveBudget: (draft: BudgetDraft) => Promise<void>;
  onOpenSmsAutoCapture: (accountId?: string) => void;
  onOpenQuickAdd: () => void;
  backHandlerRef?: React.MutableRefObject<(() => boolean) | null>;
}) {
  const { t, dir } = useLocale();
  const [mode, setMode] = useState<TourMode>("idle");
  const [activeStepId, setActiveStepId] = useState<string | null>(null);
  const [shortTourStepIds, setShortTourStepIds] = useState<readonly string[]>(
    [],
  );
  const [selfAddAccounts, setSelfAddAccounts] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [countAtStepStart, setCountAtStepStart] = useState({
    accounts: ledger.accounts.length,
    categories: ledger.categories.length,
    budgets: (ledger.budgets ?? []).length,
    transactions: ledger.transactions.length,
  });

  const previousFocusRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const autoStartAttemptedRef = useRef<string>("");
  const [cardSize, setCardSize] = useState({ width: 380, height: 260 });
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  useEffect(() => {
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize, { passive: true });
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const settings = ledger.user_settings ?? defaultUserSettings;
  const isViewer = householdRole === "viewer";

  const tourContext = useMemo<TourContext>(
    () => ({
      ledger,
      page,
      apkMobile,
      demo,
      householdRole,
      settings,
      countAtStepStart,
      selfAddAccounts,
    }),
    [
      ledger,
      page,
      apkMobile,
      demo,
      householdRole,
      settings,
      countAtStepStart,
      selfAddAccounts,
    ],
  );

  const visibleSteps = useMemo<TourStep[]>(() => {
    if (mode === "short_tour") {
      return getVisibleStepsForList(shortTourStepIds, tourContext);
    }
    return getVisibleWalkthroughSteps(tourContext);
  }, [mode, shortTourStepIds, tourContext]);

  const currentIndex = useMemo(() => {
    if (!activeStepId) return -1;
    return visibleSteps.findIndex((s) => s.id === activeStepId);
  }, [visibleSteps, activeStepId]);

  const currentStep =
    currentIndex >= 0 ? visibleSteps[currentIndex] : visibleSteps[0] ?? null;

  // Capture focus before opening overlay and restore on close.
  const isOpen = mode !== "idle";
  useEffect(() => {
    if (isOpen) {
      if (!previousFocusRef.current && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
    } else if (previousFocusRef.current) {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev.isConnected) {
        try {
          prev.focus();
        } catch {
          // Ignore focus errors.
        }
      }
    }
  }, [isOpen]);

  // Reset attempt tracking only when owner or demo mode actually changes.
  const prevOwnerKeyRef = useRef(`${owner}|${demo}`);
  useEffect(() => {
    const nextKey = `${owner}|${demo}`;
    if (prevOwnerKeyRef.current === nextKey) return;
    prevOwnerKeyRef.current = nextKey;
    autoStartAttemptedRef.current = "";
    setMode("idle");
    setActiveStepId(null);
    setSelfAddAccounts(false);
  }, [owner, demo]);

  // Auto-start welcome card for brand-new users (once per owner/session load).
  useEffect(() => {
    if (loading || mode !== "idle") return;
    const key = `${owner}|${demo ? "demo" : "live"}|${demoNewSwitch ? "new" : "std"}`;
    if (autoStartAttemptedRef.current === key) return;
    if (
      shouldAutoStartOnboarding({
        state,
        demo,
        isViewer,
        locked,
        demoNewSwitch,
      })
    ) {
      autoStartAttemptedRef.current = key;
      setMode("welcome");
    }
  }, [loading, mode, owner, demo, demoNewSwitch, state, isViewer, locked]);

  // Snapshot counts when entering a new step (for action step waitFor predicates).
  useEffect(() => {
    if (mode !== "walkthrough" && mode !== "short_tour") return;
    setCountAtStepStart({
      accounts: ledger.accounts.length,
      categories: ledger.categories.length,
      budgets: (ledger.budgets ?? []).length,
      transactions: ledger.transactions.length,
    });
    setMenuOpen(false);
    setChaptersOpen(false);
  }, [activeStepId, mode]);

  // Navigate to the step's page when entering a step.
  useEffect(() => {
    if (mode !== "walkthrough" && mode !== "short_tour") return;
    if (!currentStep) return;
    const targetPage = resolveStepPage(currentStep, apkMobile);
    if (targetPage && targetPage !== page) {
      navigatePage(targetPage);
    }
  }, [mode, currentStep?.id, apkMobile]);

  const finishActiveFlow = useCallback(
    (persistComplete = true) => {
      const prevMode = mode;
      setMode("idle");
      setActiveStepId(null);
      setShortTourStepIds([]);
      setSelfAddAccounts(false);
      setMenuOpen(false);
      setChaptersOpen(false);
      if (prevMode === "walkthrough" && persistComplete) {
        onPersistState(completeOnboarding(state));
      }
    },
    [mode, onPersistState, state],
  );

  const goToStepById = useCallback(
    (stepId: string, completedChapter?: ChapterId) => {
      setActiveStepId(stepId);
      if (mode === "walkthrough") {
        onPersistState(setOnboardingStep(state, stepId, completedChapter));
      }
    },
    [mode, onPersistState, state],
  );

  const goNext = useCallback(() => {
    if (!currentStep) {
      finishActiveFlow(true);
      return;
    }
    const idx = visibleSteps.findIndex((s) => s.id === currentStep.id);
    const nextStep = idx >= 0 ? visibleSteps[idx + 1] : null;
    const chapterChanged =
      !nextStep || nextStep.chapter !== currentStep.chapter;
    const completedCh = chapterChanged ? currentStep.chapter : undefined;

    if (!nextStep) {
      finishActiveFlow(true);
      return;
    }
    if (currentStep.id === "accounts-add-action") {
      setSelfAddAccounts(false);
    }
    goToStepById(nextStep.id, completedCh);
  }, [currentStep, visibleSteps, finishActiveFlow, goToStepById]);

  const goBack = useCallback(() => {
    if (!currentStep) return;
    const idx = visibleSteps.findIndex((s) => s.id === currentStep.id);
    if (idx <= 0) return;
    const prevStep = visibleSteps[idx - 1];
    if (currentStep.id === "accounts-add-action") {
      setSelfAddAccounts(false);
    }
    goToStepById(prevStep.id);
  }, [currentStep, visibleSteps, goToStepById]);

  const skipCurrentChapter = useCallback(() => {
    if (!currentStep) return;
    const idx = visibleSteps.findIndex((s) => s.id === currentStep.id);
    const nextChapterStep = visibleSteps
      .slice(idx + 1)
      .find((s) => s.chapter !== currentStep.chapter);
    if (!nextChapterStep) {
      finishActiveFlow(mode === "walkthrough");
      return;
    }
    setSelfAddAccounts(false);
    goToStepById(nextChapterStep.id);
  }, [currentStep, visibleSteps, finishActiveFlow, mode, goToStepById]);

  // Action steps automatically advance once `waitFor` becomes true.
  useEffect(() => {
    if (mode !== "walkthrough" && mode !== "short_tour") return;
    if (!currentStep || currentStep.kind !== "action" || !currentStep.waitFor) {
      return;
    }
    if (currentStep.waitFor(tourContext)) {
      goNext();
    }
  }, [mode, currentStep, tourContext, goNext]);

  const pauseWalkthrough = useCallback(() => {
    const prevMode = mode;
    const stepId = currentStep?.id ?? state.current_step ?? ALL_TOUR_STEPS[0].id;
    setMode("idle");
    setMenuOpen(false);
    setChaptersOpen(false);
    setSelfAddAccounts(false);
    if (prevMode === "welcome" || prevMode === "walkthrough") {
      onPersistState(pauseOnboarding(state, stepId));
    }
  }, [mode, currentStep?.id, state, onPersistState]);

  const skipWalkthrough = useCallback(() => {
    setMode("idle");
    setActiveStepId(null);
    setMenuOpen(false);
    setChaptersOpen(false);
    setSelfAddAccounts(false);
    onPersistState(skipOnboarding(state));
  }, [state, onPersistState]);

  const startWalkthrough = useCallback(() => {
    const first = ALL_TOUR_STEPS[0].id;
    setSelfAddAccounts(false);
    setShortTourStepIds([]);
    setActiveStepId(first);
    setMode("walkthrough");
    onPersistState(startOnboarding(state, first));
  }, [state, onPersistState]);

  const resumeWalkthrough = useCallback(() => {
    const fallback = ALL_TOUR_STEPS[0].id;
    const resumed = resumeOnboarding(state, fallback);
    const stepId = resumed.current_step ?? fallback;
    setSelfAddAccounts(false);
    setShortTourStepIds([]);
    setActiveStepId(stepId);
    setMode("walkthrough");
    onPersistState(resumed);
  }, [state, onPersistState]);

  const restartWalkthrough = useCallback(() => {
    const first = ALL_TOUR_STEPS[0].id;
    setSelfAddAccounts(false);
    setShortTourStepIds([]);
    setActiveStepId(first);
    setMode("walkthrough");
    onPersistState(restartOnboarding(state, first));
  }, [state, onPersistState]);

  const startChapter = useCallback(
    (chapterId: ChapterId) => {
      const ch = getChapterById(chapterId);
      if (!ch || ch.steps.length === 0) return;
      setSelfAddAccounts(false);
      setShortTourStepIds(ch.steps.map((s) => s.id));
      setActiveStepId(ch.steps[0].id);
      setMode("short_tour");
    },
    [],
  );

  const startShortTour = useCallback(
    (tourId: ShortTourId) => {
      const stepIds = SHORT_TOURS[tourId];
      if (!stepIds || stepIds.length === 0) return;
      const filtered = getVisibleStepsForList(stepIds, {
        ...tourContext,
        selfAddAccounts: false,
      });
      if (filtered.length === 0) return;
      setSelfAddAccounts(false);
      setShortTourStepIds(stepIds);
      setActiveStepId(filtered[0].id);
      setMode("short_tour");
    },
    [tourContext],
  );

  const dismissTip = useCallback(
    (tipId: string) => {
      onPersistState(dismissOnboardingTip(state, tipId));
    },
    [state, onPersistState],
  );

  const handleBackPress = useCallback((): boolean => {
    if (mode === "idle") return false;
    pauseWalkthrough();
    return true;
  }, [mode, pauseWalkthrough]);

  useEffect(() => {
    if (backHandlerRef) {
      backHandlerRef.current = handleBackPress;
    }
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, handleBackPress]);

  // Overlay visibility: hide spotlight while an external modal/sheet is open on action steps or CTA modals.
  const isTemporarilyPausedForModal =
    (mode === "walkthrough" || mode === "short_tour") && hasExternalModalOpen;

  const targetId =
    (mode === "walkthrough" || mode === "short_tour") &&
    !isTemporarilyPausedForModal &&
    currentStep
      ? resolveStepTarget(currentStep, apkMobile)
      : null;

  const { element: targetEl, rect: targetRect } = useTourTarget(
    targetId,
    (mode === "walkthrough" || mode === "short_tour") &&
      !isTemporarilyPausedForModal,
  );

  // Measure the card for accurate placement.
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      setCardSize((prev) =>
        Math.abs(prev.width - r.width) > 2 || Math.abs(prev.height - r.height) > 2
          ? { width: r.width, height: r.height }
          : prev,
      );
    }
  }, [mode, currentStep?.id, chaptersOpen, targetRect?.top, targetRect?.left, viewport.width]);

  // Announce step changes & move focus to card.
  useEffect(() => {
    if (!isOpen || isTemporarilyPausedForModal) return;
    if (mode === "welcome") {
      setAnnouncement(t("tour.welcomeTitle"));
    } else if (currentStep) {
      setAnnouncement(t(currentStep.titleKey));
    }
    const timer = window.setTimeout(() => {
      cardRef.current?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(timer);
  }, [isOpen, isTemporarilyPausedForModal, mode, currentStep?.id, t]);

  // Escape pauses; Tab stays inside dialog (plus interactive target on action steps).
  useEffect(() => {
    if (!isOpen || isTemporarilyPausedForModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        pauseWalkthrough();
        return;
      }
      if (e.key === "Tab" && cardRef.current) {
        const focusables = getFocusableElements(cardRef.current);
        if (currentStep?.kind === "action" && targetEl) {
          if (!focusables.includes(targetEl)) {
            focusables.push(targetEl);
          }
        }
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!activeEl || activeEl === first || !focusables.includes(activeEl)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!activeEl || activeEl === last || !focusables.includes(activeEl)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    isOpen,
    isTemporarilyPausedForModal,
    pauseWalkthrough,
    currentStep?.kind,
    targetEl,
  ]);

  // Step counter within current chapter.
  const chapterStepMeta = useMemo(() => {
    if (!currentStep) return { index: 1, total: 1, chapterTitle: "" };
    if (mode === "short_tour") {
      return {
        index: Math.max(1, currentIndex + 1),
        total: Math.max(1, visibleSteps.length),
        chapterTitle: t("tour.chapterTourLabel"),
      };
    }
    const chSteps = visibleSteps.filter((s) => s.chapter === currentStep.chapter);
    const idx = chSteps.findIndex((s) => s.id === currentStep.id);
    const ch = getChapterById(currentStep.chapter);
    return {
      index: Math.max(1, idx + 1),
      total: Math.max(1, chSteps.length),
      chapterTitle: ch ? t(ch.titleKey) : "",
    };
  }, [currentStep, mode, currentIndex, visibleSteps, t]);

  const popoverLayout = useMemo(
    () =>
      computePopoverLayout({
        targetRect: targetId ? targetRect : null,
        cardWidth: Math.min(cardSize.width, viewport.width - 24),
        cardHeight: Math.min(cardSize.height, viewport.height - 24),
        placement: currentStep?.placement ?? "auto",
        rtl: dir === "rtl",
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
      }),
    [
      targetId,
      targetRect,
      cardSize.width,
      cardSize.height,
      currentStep?.placement,
      dir,
      viewport.width,
      viewport.height,
    ],
  );

  const controller = useMemo<TourController>(
    () => ({
      state,
      mode,
      active: mode !== "idle",
      startWalkthrough,
      resumeWalkthrough,
      restartWalkthrough,
      startChapter,
      startShortTour,
      pauseWalkthrough,
      skipWalkthrough,
      dismissTip,
      handleBackPress,
    }),
    [
      state,
      mode,
      startWalkthrough,
      resumeWalkthrough,
      restartWalkthrough,
      startChapter,
      startShortTour,
      pauseWalkthrough,
      skipWalkthrough,
      dismissTip,
      handleBackPress,
    ],
  );

  const hole =
    targetId && targetRect
      ? {
          top: Math.max(0, targetRect.top - SPOTLIGHT_PADDING),
          left: Math.max(0, targetRect.left - SPOTLIGHT_PADDING),
          right: Math.min(viewport.width, targetRect.right + SPOTLIGHT_PADDING),
          bottom: Math.min(viewport.height, targetRect.bottom + SPOTLIGHT_PADDING),
        }
      : null;

  const repCurr = reportingCurrency(ledger);
  const stepBody = currentStep
    ? t(
        apkMobile && currentStep.apkBodyKey
          ? currentStep.apkBodyKey
          : currentStep.bodyKey,
        { currency: repCurr },
      )
    : "";

  const isLastStep = currentIndex >= 0 && currentIndex === visibleSteps.length - 1;

  return (
    <TourReactContext.Provider value={controller}>
      {children}

      {/* Screen-reader live region for step announcements */}
      <div className="tour-sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Floating pill when action step / modal temporarily pauses the spotlight */}
      {isTemporarilyPausedForModal && (
        <div className="tour-paused-pill" role="status">
          <span>{t("tour.pausedPill")}</span>
        </div>
      )}

      {/* Welcome card */}
      {mode === "welcome" && !hasExternalModalOpen && (
        <div className="tour-backdrop is-centered">
          <div
            ref={cardRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-welcome-title"
            aria-describedby="tour-welcome-body"
            className="tour-card tour-welcome-card"
          >
            <div className="tour-welcome-mark">
              <img src="/icons/icon.svg" alt="" width={40} height={40} />
            </div>
            <h2 id="tour-welcome-title">{t("tour.welcomeTitle")}</h2>
            <p id="tour-welcome-body" className="muted">
              {t("tour.welcomeBody")}
            </p>
            <div className="tour-welcome-estimate">
              <Clock size={14} aria-hidden />
              <span>{t("tour.welcomeEstimate")}</span>
            </div>
            <div className="tour-welcome-actions">
              <Button variant="primary" type="button" onClick={startWalkthrough}>
                {t("tour.start")}{" "}
                <ArrowRight size={15} className="rtl-flip" aria-hidden />
              </Button>
              <Button variant="secondary" type="button" onClick={pauseWalkthrough}>
                {t("tour.later")}
              </Button>
              <Button variant="text" type="button" onClick={skipWalkthrough}>
                {t("tour.skipSetup")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Active walkthrough or short tour overlay */}
      {(mode === "walkthrough" || mode === "short_tour") &&
        !isTemporarilyPausedForModal &&
        currentStep && (
          <div className="tour-layer" data-tour-step={currentStep.id}>
            {/* 4-panel spotlight scrim so action holes remain genuinely clickable */}
            {hole ? (
              <>
                <div
                  className="tour-scrim-piece"
                  style={{ top: 0, left: 0, right: 0, height: hole.top }}
                />
                <div
                  className="tour-scrim-piece"
                  style={{
                    top: hole.bottom,
                    left: 0,
                    right: 0,
                    bottom: 0,
                  }}
                />
                <div
                  className="tour-scrim-piece"
                  style={{
                    top: hole.top,
                    left: 0,
                    width: hole.left,
                    height: Math.max(0, hole.bottom - hole.top),
                  }}
                />
                <div
                  className="tour-scrim-piece"
                  style={{
                    top: hole.top,
                    left: hole.right,
                    right: 0,
                    height: Math.max(0, hole.bottom - hole.top),
                  }}
                />
                {/* For non-action steps, block clicks inside the hole too */}
                {currentStep.kind !== "action" && (
                  <div
                    className="tour-hole-blocker"
                    style={{
                      top: hole.top,
                      left: hole.left,
                      width: Math.max(0, hole.right - hole.left),
                      height: Math.max(0, hole.bottom - hole.top),
                    }}
                  />
                )}
                <div
                  className={`tour-spotlight-ring ${currentStep.kind === "action" ? "is-interactive" : ""}`}
                  style={{
                    top: hole.top,
                    left: hole.left,
                    width: Math.max(0, hole.right - hole.left),
                    height: Math.max(0, hole.bottom - hole.top),
                  }}
                  aria-hidden
                />
              </>
            ) : (
              <div className="tour-scrim-full" />
            )}

            {/* Step card */}
            <div
              ref={cardRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-labelledby="tour-step-title"
              aria-describedby="tour-step-body"
              className={`tour-card ${popoverLayout.centered ? "is-centered" : "is-anchored"} ${currentStep.kind === "form" ? "is-form-card" : ""}`}
              style={
                popoverLayout.centered
                  ? undefined
                  : {
                      top: popoverLayout.top,
                      left: popoverLayout.left,
                    }
              }
            >
              {!popoverLayout.centered && popoverLayout.arrowSide !== "none" && (
                <span
                  className={`tour-arrow is-${popoverLayout.arrowSide}`}
                  style={
                    popoverLayout.arrowSide === "top" ||
                    popoverLayout.arrowSide === "bottom"
                      ? { left: popoverLayout.arrowOffset }
                      : { top: popoverLayout.arrowOffset }
                  }
                  aria-hidden
                />
              )}

              {/* Header: chapter progress + step counter + options menu */}
              <div className="tour-card-head">
                <div className="tour-card-meta">
                  {mode === "walkthrough" ? (
                    <button
                      type="button"
                      className="tour-chapter-pill"
                      aria-expanded={chaptersOpen}
                      onClick={() => setChaptersOpen((v) => !v)}
                    >
                      <span>{chapterStepMeta.chapterTitle}</span>
                      <ChevronDown size={13} aria-hidden />
                    </button>
                  ) : (
                    <span className="tour-chapter-pill is-static">
                      {chapterStepMeta.chapterTitle}
                    </span>
                  )}
                  <span className="tour-step-counter muted small">
                    {t("tour.stepOf", {
                      current: chapterStepMeta.index,
                      total: chapterStepMeta.total,
                    })}
                  </span>
                </div>

                <div className="tour-menu-wrap">
                  <IconButton
                    icon={MoreVertical}
                    label={t("tour.menu")}
                    variant="text"
                    size="sm"
                    className="tour-menu-btn"
                    type="button"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((v) => !v)}
                  />
                  {menuOpen && (
                    <div className="tour-menu-popover" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={pauseWalkthrough}
                      >
                        <Pause size={14} aria-hidden /> {t("tour.pause")}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          if (mode === "short_tour") {
                            finishActiveFlow(false);
                          } else {
                            skipWalkthrough();
                          }
                        }}
                      >
                        <LogOut size={14} aria-hidden /> {t("tour.exit")}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Collapsible chapter list with ticks */}
              {mode === "walkthrough" && chaptersOpen && (
                <ol className="tour-chapter-list" aria-label={t("tour.chapters")}>
                  {TOUR_CHAPTERS.map((ch) => {
                    const done = state.completed_chapters.includes(ch.id);
                    const isCurrent = ch.id === currentStep.chapter;
                    return (
                      <li
                        key={ch.id}
                        className={`tour-chapter-row ${isCurrent ? "is-current" : ""} ${done ? "is-done" : ""}`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setChaptersOpen(false);
                            setSelfAddAccounts(false);
                            if (ch.steps[0]) goToStepById(ch.steps[0].id);
                          }}
                        >
                          <span className="tour-chapter-tick" aria-hidden>
                            {done ? <Check size={12} /> : null}
                          </span>
                          <span>{t(ch.titleKey)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}

              <h3 id="tour-step-title" className="tour-step-title">
                {t(currentStep.titleKey)}
              </h3>
              <p id="tour-step-body" className="tour-step-body muted">
                {stepBody}
              </p>

              {/* Optional Android SMS auto-capture CTA */}
              {currentStep.cta === "sms-auto-capture" && (
                <div className="tour-cta-row">
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() =>
                      onOpenSmsAutoCapture(ledger.accounts[0]?.id)
                    }
                  >
                    <MessageSquareText size={15} aria-hidden />{" "}
                    {t("tour.step.txSmsAndroid.cta")}
                  </Button>
                </div>
              )}

              {/* Setup / Finish inline forms */}
              {currentStep.form === "basics" && (
                <BasicsSetupForm
                  settings={settings}
                  onSaveUserSettings={onSaveUserSettings}
                  onContinue={goNext}
                />
              )}
              {currentStep.form === "accounts" && (
                <AccountsSetupForm
                  ledger={ledger}
                  busy={busy}
                  onSaveAccount={onSaveAccount}
                  onAddMyself={() => {
                    setSelfAddAccounts(true);
                    setActiveStepId("accounts-add-action");
                    navigatePage("Accounts");
                    if (mode === "walkthrough") {
                      onPersistState(
                        setOnboardingStep(state, "accounts-add-action"),
                      );
                    }
                  }}
                  onContinue={goNext}
                />
              )}
              {currentStep.form === "categories" && (
                <CategoriesSetupForm
                  ledger={ledger}
                  owner={owner}
                  busy={busy}
                  onCreateCategoriesQueued={onCreateCategoriesQueued}
                  onContinue={goNext}
                />
              )}
              {currentStep.form === "budgets" && (
                <BudgetsSetupForm
                  ledger={ledger}
                  busy={busy}
                  onSaveBudget={onSaveBudget}
                  onContinue={goNext}
                />
              )}
              {currentStep.form === "finish" && (
                <FinishSummaryForm
                  ledger={ledger}
                  onGoOverview={() => {
                    finishActiveFlow(true);
                    navigatePage("Overview");
                  }}
                  onOpenHelp={() => {
                    finishActiveFlow(true);
                    navigatePage("Help");
                  }}
                  onAddFirstTransaction={() => {
                    finishActiveFlow(true);
                    navigatePage("Overview");
                    onOpenQuickAdd();
                  }}
                />
              )}

              {/* Footer controls on every card */}
              <div className="tour-card-footer">
                <div className="tour-footer-left">
                  <Button
                    variant="secondary"
                    className="tour-nav-btn"
                    type="button"
                    disabled={currentIndex <= 0}
                    onClick={goBack}
                  >
                    <ArrowLeft size={14} className="rtl-flip" aria-hidden />{" "}
                    {t("tour.back")}
                  </Button>
                  {mode === "walkthrough" && currentStep.chapter !== "finish" && (
                    <Button
                      variant="text"
                      className="tour-skip-ch-btn"
                      type="button"
                      onClick={skipCurrentChapter}
                    >
                      <SkipForward size={13} aria-hidden />{" "}
                      {t("tour.skipChapter")}
                    </Button>
                  )}
                </div>

                {currentStep.kind === "action" ? (
                  <span className="tour-action-hint muted small">
                    {t("tour.actionHint")}
                  </span>
                ) : currentStep.kind === "info" ? (
                  <Button variant="primary" className="tour-nav-btn" type="button" onClick={goNext}>
                    {isLastStep ? t("tour.done") : t("tour.next")}{" "}
                    {!isLastStep && (
                      <ArrowRight size={14} className="rtl-flip" aria-hidden />
                    )}
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        )}
    </TourReactContext.Provider>
  );
}
