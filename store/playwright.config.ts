import { defineConfig } from "@playwright/test";

// Store assets only: `npm run store:shots` captures the Play Store screenshots, feature
// graphic and icon from demo mode. The app's phone layout (?apk=1) only exists in the
// Vite dev server, so this starts that rather than the production preview.
export default defineConfig({
  testDir: ".",
  testMatch: "capture.spec.ts",
  outputDir: "../test-results/store",
  timeout: 240_000,
  workers: 1,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:4185" },
  webServer: {
    command: "npx vite --host 127.0.0.1 --port 4185 --strictPort",
    // Playwright runs this from the config's folder; the app lives one level up.
    cwd: "..",
    stdout: "pipe",
    url: "http://127.0.0.1:4185",
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
