import { expect, type Page, test } from "@playwright/test";
import type { AcquisitionEvent } from "@zk-sats/core";
import { seedLedgerRows, seedPreferences } from "./ledger-helpers";

const SAMPLE_INTERVAL_MS = 100;
const SAMPLE_COUNT = 16;
const LAST_CHANGE_BUDGET_MS = 1_100;
const STABLE_SAMPLE_MS = 150;
const STABLE_ATTEMPTS = 80;

const acquisition = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: null,
  sourceLabel: null,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

const areaPaths = (page: Page) =>
  page.locator('[data-slot="chart"] .recharts-area-curve');

const readPaths = async (page: Page): Promise<string[]> =>
  areaPaths(page).evaluateAll((paths) =>
    paths.map((path) => path.getAttribute("d") ?? ""),
  );

const samePaths = (
  first: readonly string[],
  second: readonly string[],
): boolean => JSON.stringify(first) === JSON.stringify(second);

const waitForStablePaths = async (page: Page): Promise<string[]> => {
  let previous: string[] = [];
  let stable = false;

  for (let attempt = 0; attempt < STABLE_ATTEMPTS && !stable; attempt += 1) {
    await page.waitForTimeout(STABLE_SAMPLE_MS);
    const current = await readPaths(page);
    stable = current.length === 2 && samePaths(current, previous);
    previous = current;
  }

  expect(stable).toBe(true);

  return previous;
};

const toggleAndSample = async (page: Page): Promise<number> => {
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const startedAt = Date.now();

  await toggle.click();

  let previous: string[] | null = null;
  let lastChangeMs = -1;

  for (let sample = 0; sample < SAMPLE_COUNT; sample += 1) {
    await page.waitForTimeout(SAMPLE_INTERVAL_MS);
    const current = await readPaths(page);
    expect(current).toHaveLength(2);
    if (previous !== null && !samePaths(current, previous)) {
      lastChangeMs = Date.now() - startedAt;
    }
    previous = current;
  }

  return lastChangeMs;
};

const recordErrors = (
  page: Page,
): { pageErrors: string[]; consoleErrors: string[] } => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });

  return { pageErrors, consoleErrors };
};

const seedHomeCharts = async (page: Page): Promise<void> => {
  await seedPreferences(page, { currency: "USD", lastBackupAt: null });
  await seedLedgerRows(page, {
    events: [
      acquisition("evt_first", Date.UTC(2024, 0, 10), 1_000_000, 20_000),
      acquisition("evt_second", Date.UTC(2024, 1, 20), 500_000, 15_000),
    ],
  });
  await expect(areaPaths(page)).toHaveCount(2);
};

test.describe("home sidebar charts", () => {
  test("toggling the sidebar on Home settles both charts without replay", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = recordErrors(page);
    const sidebar = page.locator('[data-slot="sidebar"][data-state]');

    await seedHomeCharts(page);
    await waitForStablePaths(page);

    const collapseLastChange = await toggleAndSample(page);
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    expect(collapseLastChange).toBeLessThanOrEqual(LAST_CHANGE_BUDGET_MS);
    await expect(areaPaths(page)).toHaveCount(2);
    await waitForStablePaths(page);

    const expandLastChange = await toggleAndSample(page);
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    expect(expandLastChange).toBeLessThanOrEqual(LAST_CHANGE_BUDGET_MS);
    await expect(areaPaths(page)).toHaveCount(2);
    await waitForStablePaths(page);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("both charts are settled and static under reduced motion", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = recordErrors(page);
    const toggle = page.getByRole("button", { name: "Toggle sidebar" });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedHomeCharts(page);
    await waitForStablePaths(page);

    await toggle.click();
    const collapsedPaths = await waitForStablePaths(page);

    await toggle.click();
    const expandedPaths = await waitForStablePaths(page);

    await page.waitForTimeout(800);
    expect(await readPaths(page)).toEqual(expandedPaths);
    expect(collapsedPaths).toHaveLength(2);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
