import { defineConfig } from "@playwright/test";

// Temporary: screenshots for a visual review of this branch. Not part of CI.
export default defineConfig({
  testDir: ".",
  testMatch: "shots.spec.ts",
  outputDir: "../test-results/review",
  timeout: 240_000,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4186", actionTimeout: 5_000 },
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4186 --strictPort",
    cwd: "..",
    url: "http://127.0.0.1:4186",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
