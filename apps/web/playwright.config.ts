import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);

// Set this when the browser is installed outside Playwright's own folder.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;

/**
 * Runs against the production builds and a real PostgreSQL (DATABASE_URL in ".env").
 * `pnpm test:e2e` builds first. Servers that already run on these ports are reused.
 */
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    locale: "pl-PL",
    trace: "on-first-retry",
    launchOptions: { executablePath },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "pnpm --filter @przepisy/api run start",
      url: "http://localhost:4000/health",
      reuseExistingServer: !isCI,
    },
    {
      command: "pnpm --filter @przepisy/web run start",
      url: "http://localhost:3000",
      reuseExistingServer: !isCI,
    },
  ],
});
