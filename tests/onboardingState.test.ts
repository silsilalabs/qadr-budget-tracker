import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  ALL_CHAPTER_IDS,
  completeOnboarding,
  countCompletedSetupChapters,
  createInitialOnboardingState,
  dismissOnboardingTip,
  EXISTING_USER_BANNER_TIP,
  hasDemoNewOnboardingParam,
  initializeOnboardingForUser,
  isTipDismissed,
  loadLocalOnboarding,
  markChapterCompleted,
  ONBOARDING_VERSION,
  onboardingStorageKey,
  parseOnboardingState,
  PAUSE_CHIP_DISMISSED_TIP,
  pauseOnboarding,
  restartOnboarding,
  resumeOnboarding,
  saveLocalOnboarding,
  setOnboardingStep,
  shouldAutoStartOnboarding,
  skipOnboarding,
  startOnboarding,
  validateOnboardingState,
  type OnboardingState,
} from "../src/onboarding/onboardingState.ts";
import { normalizeRecord, type StorageLike } from "../src/backendTypes.ts";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

test("state transitions: start, advance, pause, resume, skip, complete, restart", () => {
  const t0 = "2026-12-07T08:00:00.000Z";
  const initial = createInitialOnboardingState(t0);
  assert.equal(initial.status, "not_started");
  assert.equal(initial.version, ONBOARDING_VERSION);
  assert.equal(initial.current_step, null);
  assert.deepEqual(initial.completed_chapters, []);

  const started = startOnboarding(initial, "basics-prefs", "2026-12-07T08:01:00.000Z");
  assert.equal(started.status, "in_progress");
  assert.equal(started.current_step, "basics-prefs");

  const next = setOnboardingStep(started, "accounts-setup", "basics", "2026-12-07T08:02:00.000Z");
  assert.equal(next.current_step, "accounts-setup");
  assert.deepEqual(next.completed_chapters, ["basics"]);
  assert.equal(countCompletedSetupChapters(next), 1);

  const paused = pauseOnboarding(next, undefined, "2026-12-07T08:03:00.000Z");
  assert.equal(paused.status, "paused");
  assert.equal(paused.current_step, "accounts-setup");

  const dismissedChip = dismissOnboardingTip(paused, PAUSE_CHIP_DISMISSED_TIP);
  assert.equal(isTipDismissed(dismissedChip, PAUSE_CHIP_DISMISSED_TIP), true);

  const resumed = resumeOnboarding(dismissedChip, "basics-prefs", "2026-12-07T08:04:00.000Z");
  assert.equal(resumed.status, "in_progress");
  assert.equal(resumed.current_step, "accounts-setup");
  assert.equal(isTipDismissed(resumed, PAUSE_CHIP_DISMISSED_TIP), false);

  const skipped = skipOnboarding(resumed, "2026-12-07T08:05:00.000Z");
  assert.equal(skipped.status, "skipped");
  assert.equal(skipped.current_step, null);

  const completed = completeOnboarding(resumed, "2026-12-07T08:06:00.000Z");
  assert.equal(completed.status, "completed");
  assert.equal(completed.current_step, null);
  assert.equal(completed.completed_chapters.length, ALL_CHAPTER_IDS.length);

  const withBannerDismissed = dismissOnboardingTip(completed, EXISTING_USER_BANNER_TIP);
  const restarted = restartOnboarding(withBannerDismissed, "basics-prefs", "2026-12-07T08:07:00.000Z");
  assert.equal(restarted.status, "in_progress");
  assert.equal(restarted.current_step, "basics-prefs");
  assert.deepEqual(restarted.completed_chapters, []);
  assert.equal(isTipDismissed(restarted, EXISTING_USER_BANNER_TIP), true);

  const withCh = markChapterCompleted(restarted, "accounts");
  assert.deepEqual(withCh.completed_chapters, ["accounts"]);
  // Idempotent chapter completion
  assert.deepEqual(markChapterCompleted(withCh, "accounts").completed_chapters, ["accounts"]);
});

test("validation rejects bad or partial JSON and handles version bump", () => {
  assert.equal(parseOnboardingState(null), null);
  assert.equal(parseOnboardingState("not an object"), null);
  assert.equal(parseOnboardingState([]), null);
  assert.equal(parseOnboardingState({ status: "in_progress" }), null); // missing version
  assert.equal(parseOnboardingState({ version: 0, status: "in_progress" }), null);
  assert.equal(parseOnboardingState({ version: 1, status: "unknown_status" }), null);
  assert.equal(parseOnboardingState({ version: ONBOARDING_VERSION + 5, status: "completed" }), null);

  const fallback = validateOnboardingState({ broken: true });
  assert.equal(fallback.status, "not_started");
  assert.equal(fallback.version, ONBOARDING_VERSION);

  // Deduplicates and drops unknown chapter ids
  const cleaned = parseOnboardingState({
    version: 1,
    status: "paused",
    current_step: "accounts-setup",
    completed_chapters: ["basics", "basics", "nonexistent", "accounts"],
    dismissed_tips: ["tip-a", "", 123, "tip-a"],
    updated_at: "2026-12-07T08:00:00.000Z",
  });
  assert.ok(cleaned);
  assert.deepEqual(cleaned.completed_chapters, ["basics", "accounts"]);
  assert.deepEqual(cleaned.dismissed_tips, ["tip-a"]);

  // Version bump: clears stale current_step on paused/in_progress while keeping completed_chapters
  const bumped = parseOnboardingState(
    {
      version: 1,
      status: "paused",
      current_step: "legacy-step-id",
      completed_chapters: ["basics"],
      dismissed_tips: ["tip-1"],
      updated_at: "2026-01-01T00:00:00.000Z",
    },
    2,
    "2026-12-07T09:00:00.000Z",
  );
  assert.ok(bumped);
  assert.equal(bumped.version, 2);
  assert.equal(bumped.status, "paused");
  assert.equal(bumped.current_step, null);
  assert.deepEqual(bumped.completed_chapters, ["basics"]);
  assert.deepEqual(bumped.dismissed_tips, ["tip-1"]);
});

test("existing user with at least one account and one transaction is marked completed silently", () => {
  const existing = initializeOnboardingForUser({
    stored: null,
    accountsCount: 1,
    transactionsCount: 1,
    now: "2026-12-07T10:00:00.000Z",
  });
  assert.equal(existing.autoCompletedExistingUser, true);
  assert.equal(existing.state.status, "completed");
  assert.equal(existing.state.completed_chapters.length, ALL_CHAPTER_IDS.length);

  // User with accounts but zero transactions still gets onboarding
  const accountsOnly = initializeOnboardingForUser({
    stored: null,
    accountsCount: 2,
    transactionsCount: 0,
  });
  assert.equal(accountsOnly.autoCompletedExistingUser, false);
  assert.equal(accountsOnly.state.status, "not_started");

  // Brand-new user with empty ledger gets not_started
  const brandNew = initializeOnboardingForUser({
    stored: null,
    accountsCount: 0,
    transactionsCount: 0,
  });
  assert.equal(brandNew.autoCompletedExistingUser, false);
  assert.equal(brandNew.state.status, "not_started");

  // Stored state wins over data heuristic
  const storedPaused: OnboardingState = pauseOnboarding(
    startOnboarding(createInitialOnboardingState(), "budgets-setup"),
  );
  const kept = initializeOnboardingForUser({
    stored: storedPaused,
    accountsCount: 3,
    transactionsCount: 50,
  });
  assert.equal(kept.autoCompletedExistingUser, false);
  assert.equal(kept.state.status, "paused");
  assert.equal(kept.state.current_step, "budgets-setup");
});

test("auto-start rules respect demo mode, viewers, app lock, and ?onboarding=new", () => {
  const notStarted = createInitialOnboardingState();
  const paused = pauseOnboarding(startOnboarding(notStarted, "basics-prefs"));

  assert.equal(
    shouldAutoStartOnboarding({ state: notStarted, demo: false, isViewer: false, locked: false }),
    true,
  );
  assert.equal(
    shouldAutoStartOnboarding({ state: paused, demo: false, isViewer: false, locked: false }),
    false,
  );
  assert.equal(
    shouldAutoStartOnboarding({ state: notStarted, demo: false, isViewer: true, locked: false }),
    false,
  );
  assert.equal(
    shouldAutoStartOnboarding({ state: notStarted, demo: false, isViewer: false, locked: true }),
    false,
  );
  assert.equal(
    shouldAutoStartOnboarding({ state: notStarted, demo: true, isViewer: false, locked: false }),
    false,
  );
  assert.equal(
    shouldAutoStartOnboarding({
      state: notStarted,
      demo: true,
      isViewer: false,
      locked: false,
      demoNewSwitch: true,
    }),
    true,
  );

  assert.equal(hasDemoNewOnboardingParam("?onboarding=new"), true);
  assert.equal(hasDemoNewOnboardingParam("?apk=1&onboarding=new"), true);
  assert.equal(hasDemoNewOnboardingParam("?onboarding=other"), false);
  assert.equal(hasDemoNewOnboardingParam(""), false);
});

test("localStorage fallback round-trips per owner and handles corrupt data", () => {
  const storage = memoryStorage();
  const state = pauseOnboarding(
    setOnboardingStep(startOnboarding(createInitialOnboardingState(), "basics-prefs"), "accounts-setup", "basics"),
  );
  assert.equal(onboardingStorageKey("user-1"), "qadr.onboarding.v1.user-1");

  saveLocalOnboarding(storage, "user-1", state);
  const loaded = loadLocalOnboarding(storage, "user-1");
  assert.deepEqual(loaded, state);
  assert.equal(loadLocalOnboarding(storage, "user-2"), null);

  storage.setItem(onboardingStorageKey("user-3"), "{not valid json");
  assert.equal(loadLocalOnboarding(storage, "user-3"), null);
});

test("normalizeRecord preserves valid onboarding state on user_settings and ignores invalid", () => {
  const state = pauseOnboarding(startOnboarding(createInitialOnboardingState(), "basics-prefs"));
  const valid = normalizeRecord("user_settings", {
    id: "us-1",
    reporting_currency: "AED",
    confirm_foreign_mode: "always",
    confirm_foreign_threshold: 5000,
    onboarding: state,
  });
  assert.deepEqual(valid.onboarding, state);

  const invalid = normalizeRecord("user_settings", {
    id: "us-2",
    reporting_currency: "AED",
    confirm_foreign_mode: "always",
    confirm_foreign_threshold: 5000,
    onboarding: { bad: true } as unknown as OnboardingState,
  });
  assert.equal(invalid.onboarding, undefined);
});

test("onboarding migration SQL is idempotent and only adds nullable jsonb column", async () => {
  const sql = await readFile(
    new URL("../supabase/migrations/20261207000300_onboarding_state.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /alter table public\.qadr_user_settings/i);
  assert.match(sql, /add column if not exists onboarding jsonb/i);
});
