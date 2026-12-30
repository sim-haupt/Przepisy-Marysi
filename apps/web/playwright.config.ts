import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);

// Set this when the browser is installed outside Playwright's own folder.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined;

/** A stand-in for OpenAI and for the email service, so that no test costs money or sends anything away. */
export const FAKE_OPENAI = "http://localhost:4010";

const DESIGN_SYSTEM = "**/design-system.spec.ts";
const BACKUP = "**/backup.spec.ts";

/**
 * Runs against the production builds and a real PostgreSQL (DATABASE_URL in ".env").
 * `pnpm test:e2e` builds first. Servers that already run on these ports are reused, except for
 * the API: another one could use the real OpenAI.
 */
export default defineConfig({
  testDir: "./e2e",
  // Adds the example recipes, and removes them after the tests if they were not there.
  globalSetup: "./e2e/example-recipes.ts",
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
    {
      name: "desktop",
      testIgnore: [DESIGN_SYSTEM, BACKUP],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "phone",
      testIgnore: [DESIGN_SYSTEM, BACKUP],
      use: { ...devices["Pixel 7"] },
    },
    {
      // The preview page exists only in `next dev`, which has its own port here.
      name: "design-system",
      testMatch: DESIGN_SYSTEM,
      use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3001" },
    },
    {
      // Alone and last, because a copy contains the recipes of all other tests.
      name: "backup",
      testMatch: BACKUP,
      dependencies: ["desktop", "phone", "design-system"],
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @przepisy/api exec tsx test/e2e-openai.ts",
      url: `${FAKE_OPENAI}/health`,
      reuseExistingServer: false,
    },
    {
      command: "pnpm --filter @przepisy/api run start",
      url: "http://localhost:4000/health",
      reuseExistingServer: false,
      env: {
        ADMIN_EMAIL: "owner@example.com",
        RESEND_API_KEY: "e2e",
        RESEND_BASE_URL: FAKE_OPENAI,
        PUSH_TEST_ORIGIN: FAKE_OPENAI,
        OPENAI_API_KEY: "e2e",
        OPENAI_BASE_URL: FAKE_OPENAI,
        OPENAI_MODEL: "e2e",
        OPENAI_IMAGE_MODEL: "e2e",
      },
    },
    {
      command: "pnpm --filter @przepisy/web run start",
      url: "http://localhost:3000",
      reuseExistingServer: !isCI,
    },
    {
      command: "pnpm --filter @przepisy/web exec next dev --port 3001",
      url: "http://localhost:3001/design-system",
      reuseExistingServer: !isCI,
    },
  ],
});
