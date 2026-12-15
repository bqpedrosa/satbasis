import { expect, type Page, test } from "@playwright/test";
import type { AcquisitionEvent } from "@zk-sats/core";
import { seedLedgerRows, seedPreferences } from "./ledger-helpers";

const VIEWPORT_HEIGHT = 720;
const DEFAULT_VIEWPORT_WIDTH = 1280;
const NARROW_VIEWPORT_WIDTH = 1000;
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

const resizeWindow = async (page: Page, width: number): Promise<void> => {
  await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
};

const expectSidebarExpandedWithoutToggle = async (
  page: Page,
): Promise<void> => {
  await expect(
    page.locator('[data-slot="sidebar"][data-state]'),
  ).toHaveAttribute("data-state", "expanded");
  await expect(
    page.getByRole("button", { name: "Toggle sidebar" }),
  ).toBeHidden();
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
  test("resizing the window on Home settles both charts with the sidebar expanded", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = recordErrors(page);

    await seedHomeCharts(page);
    await waitForStablePaths(page);
    await expectSidebarExpandedWithoutToggle(page);

    await resizeWindow(page, NARROW_VIEWPORT_WIDTH);
    await expectSidebarExpandedWithoutToggle(page);
    await waitForStablePaths(page);
    await expect(areaPaths(page)).toHaveCount(2);
    await expectSidebarExpandedWithoutToggle(page);

    await resizeWindow(page, DEFAULT_VIEWPORT_WIDTH);
    await expectSidebarExpandedWithoutToggle(page);
    await waitForStablePaths(page);
    await expect(areaPaths(page)).toHaveCount(2);
    await expectSidebarExpandedWithoutToggle(page);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("both charts are settled and static under reduced motion", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors } = recordErrors(page);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await seedHomeCharts(page);
    await waitForStablePaths(page);

    await resizeWindow(page, NARROW_VIEWPORT_WIDTH);
    const collapsedPaths = await waitForStablePaths(page);

    await resizeWindow(page, DEFAULT_VIEWPORT_WIDTH);
    const expandedPaths = await waitForStablePaths(page);

    await page.waitForTimeout(800);
    expect(await readPaths(page)).toEqual(expandedPaths);
    expect(collapsedPaths).toHaveLength(2);
    await expectSidebarExpandedWithoutToggle(page);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
