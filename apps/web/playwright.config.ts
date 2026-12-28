import { availableParallelism } from "node:os";
import { defineConfig, devices } from "@playwright/test";
import { resolveWorkerBound } from "./src/lib/worker-bound";

// The observe harness runs this config without PLAYWRIGHT_PORT while the dev server uses 3000.
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3211);
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;

const workerBound = resolveWorkerBound(
  availableParallelism(),
  Number(process.env.PLAYWRIGHT_WORKERS),
);

export default defineConfig({
  testDir: "./playwright",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : workerBound,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "firefox",
      testMatch: "activity.spec.ts",
      grep: /signed BTC icon|edits both fields from the keyboard alone/,
      use: { ...devices["Desktop Firefox"] },
    },
  ],
  webServer: {
    command: `pnpm build && pnpm start --port ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_API_MOCKING: "enabled",
    },
  },
});
