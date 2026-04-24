import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 30 * 60 * 1000, // 30 minutes timeout for checking all URLs
  expect: {
    timeout: 5000,
  },
  fullyParallel: false, // Run sequentially to avoid GitHub rate limiting
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1, // Single worker to avoid overwhelming GitHub
  reporter: "html",
  use: {
    baseURL: process.env.BASE_URL || "https://git.harvardbusiness.org",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
