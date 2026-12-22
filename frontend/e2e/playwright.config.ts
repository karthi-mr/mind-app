/**
 * End-to-end tests. Run with `make e2e`: it starts a separate, empty copy of the app
 * (`mindforge-verify`) and runs these in the Playwright container against it, so your own
 * accounts and maps are never touched.
 */
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:8099";

export default defineConfig({
  testDir: ".",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  outputDir: "test-results",
  use: {
    // `make e2e` runs the browser inside the app container's network, so the app is
    // http://localhost: browsers only run service workers over https or on localhost.
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
