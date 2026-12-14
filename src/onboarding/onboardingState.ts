import type { StorageLike } from "../backendTypes.ts";

export const ONBOARDING_VERSION = 1;

export type ChapterId =
  | "basics"
  | "accounts"
  | "categories-budgets"
  | "getting-transactions"
  | "everyday-screens"
  | "planning"
  | "privacy-safety"
  | "finish";

export const ALL_CHAPTER_IDS: readonly ChapterId[] = [
  "basics",
  "accounts",
  "categories-budgets",
  "getting-transactions",
  "everyday-screens",
  "planning",
  "privacy-safety",
  "finish",
];

export const SETUP_CHAPTER_IDS: readonly ChapterId[] = [
  "basics",
  "accounts",
  "categories-budgets",
];

export type OnboardingStatus =
  | "not_started"
  | "in_progress"
  | "paused"
  | "skipped"
  | "completed";

export type OnboardingState = {
  version: number;
  status: OnboardingStatus;
  current_step: string | null;
  completed_chapters: ChapterId[];
  dismissed_tips: string[];
  updated_at: string;
};

export const EXISTING_USER_BANNER_TIP = "existing_user_tour_banner";
export const PAUSE_CHIP_DISMISSED_TIP = "pause_chip_dismissed";

const VALID_STATUSES = new Set<OnboardingStatus>([
  "not_started",
  "in_progress",
  "paused",
  "skipped",
  "completed",
]);

const VALID_CHAPTERS = new Set<string>(ALL_CHAPTER_IDS);

function nowIso(now?: string): string {
  return now ?? new Date().toISOString();
}

export function createInitialOnboardingState(now?: string): OnboardingState {
  return {
    version: ONBOARDING_VERSION,
    status: "not_started",
    current_step: null,
    completed_chapters: [],
    dismissed_tips: [],
    updated_at: nowIso(now),
  };
}

function dedupeStrings(raw: unknown, max = 100): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim() && !seen.has(item)) {
      seen.add(item);
      out.push(item);
      if (out.length >= max) break;
    }
  }
  return out;
}

function dedupeChapters(raw: unknown): ChapterId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<ChapterId>();
  const out: ChapterId[] = [];
  for (const item of raw) {
    if (typeof item === "string" && VALID_CHAPTERS.has(item)) {
      const id = item as ChapterId;
      if (!seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  return out;
}

/**
 * Validates raw JSON into an OnboardingState, returning null if missing or invalid.
 * Handles version bumps gracefully: older in-progress/paused states clear stale
 * `current_step` while preserving completed chapters and dismissed tips.
 */
export function parseOnboardingState(
  raw: unknown,
  currentVersion: number = ONBOARDING_VERSION,
  now?: string,
): OnboardingState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const version = Number(obj.version);
  if (!Number.isInteger(version) || version < 1) return null;

  if (
    typeof obj.status !== "string" ||
    !VALID_STATUSES.has(obj.status as OnboardingStatus)
  ) {
    return null;
  }
  const status = obj.status as OnboardingStatus;

  const rawStep = obj.current_step;
  const current_step =
    rawStep === null || rawStep === undefined
      ? null
      : typeof rawStep === "string" && rawStep.trim()
        ? rawStep.trim()
        : null;

  const completed_chapters = dedupeChapters(obj.completed_chapters);
  const dismissed_tips = dedupeStrings(obj.dismissed_tips);
  const updated_at =
    typeof obj.updated_at === "string" && obj.updated_at.trim()
      ? obj.updated_at.trim()
      : nowIso(now);

  // Version ahead of this client -> treat as unparseable so we reset cleanly.
  if (version > currentVersion) return null;

  // Material version bump: keep completed/skipped status, but clear potentially
  // stale step pointers if the user was mid-walkthrough.
  if (version < currentVersion) {
    return {
      version: currentVersion,
      status,
      current_step:
        status === "in_progress" || status === "paused" ? null : current_step,
      completed_chapters,
      dismissed_tips,
      updated_at: nowIso(now),
    };
  }

  return {
    version,
    status,
    current_step:
      status === "completed" || status === "skipped" || status === "not_started"
        ? null
        : current_step,
    completed_chapters,
    dismissed_tips,
    updated_at,
  };
}

/** Validates raw data and falls back to `not_started` if bad or partial. */
export function validateOnboardingState(
  raw: unknown,
  currentVersion: number = ONBOARDING_VERSION,
  now?: string,
): OnboardingState {
  return (
    parseOnboardingState(raw, currentVersion, now) ?? {
      ...createInitialOnboardingState(now),
      version: currentVersion,
    }
  );
}

/**
 * Resolves initial onboarding state for a user on load.
 * Existing users who already have at least one account and one transaction when
 * onboarding state is first created are silently marked `completed`.
 */
export function initializeOnboardingForUser(params: {
  stored: unknown;
  accountsCount: number;
  transactionsCount: number;
  currentVersion?: number;
  now?: string;
}): { state: OnboardingState; autoCompletedExistingUser: boolean } {
  const version = params.currentVersion ?? ONBOARDING_VERSION;
  const existing = parseOnboardingState(params.stored, version, params.now);
  if (existing) {
    return { state: existing, autoCompletedExistingUser: false };
  }

  if (params.accountsCount >= 1 && params.transactionsCount >= 1) {
    return {
      state: {
        version,
        status: "completed",
        current_step: null,
        completed_chapters: [...ALL_CHAPTER_IDS],
        dismissed_tips: [],
        updated_at: nowIso(params.now),
      },
      autoCompletedExistingUser: true,
    };
  }

  return {
    state: {
      ...createInitialOnboardingState(params.now),
      version,
    },
    autoCompletedExistingUser: false,
  };
}

export function startOnboarding(
  state: OnboardingState,
  firstStepId: string,
  now?: string,
): OnboardingState {
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "in_progress",
    current_step: firstStepId,
    dismissed_tips: state.dismissed_tips.filter(
      (id) => id !== PAUSE_CHIP_DISMISSED_TIP,
    ),
    updated_at: nowIso(now),
  };
}

export function setOnboardingStep(
  state: OnboardingState,
  stepId: string,
  completedChapter?: ChapterId,
  now?: string,
): OnboardingState {
  const completed_chapters =
    completedChapter && !state.completed_chapters.includes(completedChapter)
      ? [...state.completed_chapters, completedChapter]
      : state.completed_chapters;
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "in_progress",
    current_step: stepId,
    completed_chapters,
    updated_at: nowIso(now),
  };
}

export function markChapterCompleted(
  state: OnboardingState,
  chapterId: ChapterId,
  now?: string,
): OnboardingState {
  if (state.completed_chapters.includes(chapterId)) {
    return { ...state, updated_at: nowIso(now) };
  }
  return {
    ...state,
    completed_chapters: [...state.completed_chapters, chapterId],
    updated_at: nowIso(now),
  };
}

export function pauseOnboarding(
  state: OnboardingState,
  stepId?: string | null,
  now?: string,
): OnboardingState {
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "paused",
    current_step: stepId !== undefined ? stepId : state.current_step,
    dismissed_tips: state.dismissed_tips.filter(
      (id) => id !== PAUSE_CHIP_DISMISSED_TIP,
    ),
    updated_at: nowIso(now),
  };
}

export function resumeOnboarding(
  state: OnboardingState,
  fallbackStepId: string,
  now?: string,
): OnboardingState {
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "in_progress",
    current_step: state.current_step ?? fallbackStepId,
    dismissed_tips: state.dismissed_tips.filter(
      (id) => id !== PAUSE_CHIP_DISMISSED_TIP,
    ),
    updated_at: nowIso(now),
  };
}

export function skipOnboarding(
  state: OnboardingState,
  now?: string,
): OnboardingState {
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "skipped",
    current_step: null,
    updated_at: nowIso(now),
  };
}

export function completeOnboarding(
  state: OnboardingState,
  now?: string,
): OnboardingState {
  const completed = new Set<ChapterId>(state.completed_chapters);
  for (const ch of ALL_CHAPTER_IDS) completed.add(ch);
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "completed",
    current_step: null,
    completed_chapters: [...completed],
    updated_at: nowIso(now),
  };
}

export function restartOnboarding(
  state: OnboardingState,
  firstStepId: string,
  now?: string,
): OnboardingState {
  return {
    ...state,
    version: ONBOARDING_VERSION,
    status: "in_progress",
    current_step: firstStepId,
    completed_chapters: [],
    dismissed_tips: state.dismissed_tips.filter(
      (id) => id !== PAUSE_CHIP_DISMISSED_TIP,
    ),
    updated_at: nowIso(now),
  };
}

export function dismissOnboardingTip(
  state: OnboardingState,
  tipId: string,
  now?: string,
): OnboardingState {
  if (!tipId || state.dismissed_tips.includes(tipId)) return state;
  return {
    ...state,
    dismissed_tips: [...state.dismissed_tips, tipId],
    updated_at: nowIso(now),
  };
}

export function isTipDismissed(state: OnboardingState, tipId: string): boolean {
  return state.dismissed_tips.includes(tipId);
}

export function countCompletedSetupChapters(state: OnboardingState): number {
  return SETUP_CHAPTER_IDS.filter((ch) =>
    state.completed_chapters.includes(ch),
  ).length;
}

export function shouldAutoStartOnboarding(params: {
  state: OnboardingState;
  demo: boolean;
  isViewer: boolean;
  locked: boolean;
  demoNewSwitch?: boolean;
}): boolean {
  if (params.locked || params.isViewer) return false;
  if (params.state.status !== "not_started") return false;
  if (params.demo) return Boolean(params.demoNewSwitch);
  return true;
}

export function onboardingStorageKey(owner: string): string {
  return `qadr.onboarding.v1.${owner || "anonymous"}`;
}

export function loadLocalOnboarding(
  storage: StorageLike | undefined,
  owner: string,
): OnboardingState | null {
  if (!storage || !owner) return null;
  try {
    const raw = storage.getItem(onboardingStorageKey(owner));
    if (!raw) return null;
    return parseOnboardingState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLocalOnboarding(
  storage: StorageLike | undefined,
  owner: string,
  state: OnboardingState,
): void {
  if (!storage || !owner) return;
  try {
    storage.setItem(onboardingStorageKey(owner), JSON.stringify(state));
  } catch {
    // Ignore quota / private-mode storage errors.
  }
}

export function clearLocalOnboarding(
  storage: StorageLike | undefined,
  owner: string,
): void {
  if (!storage || !owner) return;
  try {
    storage.removeItem(onboardingStorageKey(owner));
  } catch {
    // Ignore storage errors.
  }
}

/** Demo-only URL switch (`?onboarding=new`), ignored outside demo mode. */
export function hasDemoNewOnboardingParam(search: string): boolean {
  try {
    return new URLSearchParams(search).get("onboarding") === "new";
  } catch {
    return false;
  }
}
