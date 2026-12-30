import { expect, test } from "@playwright/test";
import type { Source } from "@satbasis/core";
import {
  addWallet,
  boxOf,
  gotoAt,
  scrollTable,
  seedLedgerRows,
  tableContainer,
} from "./ledger-helpers";
import { expectPinnedSeparator } from "./pinned-separator-helpers";
import { gotoSettled } from "./settle";
import { closeWalletPanel, openWalletPanel } from "./wallet-panel-helpers";

const pinnedSeedSource = (id: string, label: string): Source => ({
  id,
  createdAt: Date.UTC(2024, 7, 1),
  updatedAt: Date.UTC(2024, 7, 1),
  kind: "strike",
  label,
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

test.describe("sources screen", () => {
  test("does not scroll the page sideways", async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await gotoSettled(page, "/sources");

    await expect(page.getByTestId("source-row")).toHaveCount(3);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );

    expect(overflow).toBeLessThanOrEqual(0);
  });
  test("keeps a wallet row inside the five-column table without horizontal scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1720, height: 720 });
    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await expect(
      page.getByRole("columnheader", { name: "Found at its addresses" }),
    ).toHaveCount(0);
    await expect(page.getByRole("columnheader")).toHaveCount(5);

    const layout = await page.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll("[data-testid='source-row']"),
      );
      const walletRow = rows.find((candidate) =>
        candidate.textContent?.includes("Ledger"),
      );
      const container = document.querySelector("[data-slot='table-container']");
      const actionElement = walletRow?.querySelector(
        "[data-testid='wallet-scan-now']",
      );
      const containerRect = container?.getBoundingClientRect();
      const actionRect = actionElement?.getBoundingClientRect();

      return {
        scrollWidth: container?.scrollWidth ?? 0,
        clientWidth: container?.clientWidth ?? 0,
        actionRight: actionRect?.right ?? 0,
        containerRight: containerRect?.right ?? 0,
      };
    });

    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.actionRight).toBeLessThanOrEqual(layout.containerRight);
    await expect(row.getByTestId("wallet-scan-now")).toBeVisible();

    await openWalletPanel(page);
    await expect(
      page.getByTestId("wallet-chain-external-coverage"),
    ).toContainText("External chain: 20 addresses walked");
    await expect(
      page.getByTestId("wallet-chain-internal-coverage"),
    ).toContainText("Change chain: 20 addresses walked");
    await closeWalletPanel(page);
  });
  test("pins the label column at the left edge after scrolling at 375px", async ({
    page,
  }) => {
    await gotoAt(page, 375, 667, "/sources");

    const container = tableContainer(page);
    const row = page.getByTestId("source-row").first();
    const pinnedCell = row.locator("td").first();
    const laterCell = row.locator("td").nth(2);
    const pinnedHead = page.locator("th").first();
    const laterBefore = (await boxOf(laterCell)).x;
    const containerBefore = await boxOf(container);

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedHeadAfter = await boxOf(pinnedHead);
    const pinnedCellAfter = await boxOf(pinnedCell);
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedCellAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(Math.abs(pinnedHeadAfter.x - containerAfter.x)).toBeLessThanOrEqual(
      2,
    );
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
    expect(containerBefore.x).toBe(containerAfter.x);
    await expectPinnedSeparator(pinnedHead);
    await expectPinnedSeparator(pinnedCell);
  });
  test("pins the label column at a non-mobile overflowing width", async ({
    page,
  }) => {
    await gotoAt(page, 768, 720, "/sources");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);

    const row = page.getByTestId("source-row").first();
    const laterCell = row.locator("td").nth(2);
    const laterBefore = (await boxOf(laterCell)).x;

    expect(await scrollTable(page, 150)).toBeGreaterThan(0);

    const containerAfter = await boxOf(container);
    const pinnedAfter = await boxOf(row.locator("td").first());
    const laterAfter = await boxOf(laterCell);

    expect(Math.abs(pinnedAfter.x - containerAfter.x)).toBeLessThanOrEqual(2);
    expect(laterAfter.x).toBeLessThan(laterBefore - 50);
  });
  test("leaves the full sources table visible without scrolling at 1280px", async ({
    page,
  }) => {
    await seedLedgerRows(page, {
      sources: [
        pinnedSeedSource("src_plain_strike", "Strike account"),
        pinnedSeedSource("src_plain_cold", "Cold storage"),
        pinnedSeedSource("src_plain_passport", "Passport"),
      ],
    });
    await gotoAt(page, 1280, 720, "/sources");

    const container = tableContainer(page);
    const metrics = await container.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));

    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth);

    const containerBox = await boxOf(container);
    const heads = page.locator("th");

    await expect(heads).toHaveCount(5);
    for (const index of [0, 1, 2, 3, 4]) {
      const headBox = await boxOf(heads.nth(index));

      expect(headBox.x).toBeGreaterThanOrEqual(containerBox.x - 1);
      expect(headBox.x + headBox.width).toBeLessThanOrEqual(
        containerBox.x + containerBox.width + 1,
      );
    }
    await expect(page.getByTestId("source-remove").first()).toBeVisible();
    await expect(page.getByTestId("source-open-details").first()).toBeVisible();
    await expectPinnedSeparator(page.locator("th").first());
    await expectPinnedSeparator(
      page.getByTestId("source-row").first().locator("td").first(),
    );
  });
  test("shows the full long label in a tooltip on hover and focus only when it overflows", async ({
    page,
  }) => {
    const longLabel = "A very long source label that keeps going past the cap";
    const fittingLabel = "Long but fits";

    await seedLedgerRows(page, {
      sources: [
        pinnedSeedSource("src_pinned_long", longLabel),
        pinnedSeedSource("src_pinned_short", "Short"),
        pinnedSeedSource("src_pinned_fitting", fittingLabel),
      ],
    });
    await gotoAt(page, 375, 667, "/sources");

    const tooltip = page.locator("[data-slot='tooltip-content']");
    const shortButton = page
      .getByTestId("source-row")
      .filter({ hasText: "Short" })
      .getByTestId("source-open-details");
    const fittingButton = page
      .getByTestId("source-row")
      .filter({ hasText: fittingLabel })
      .getByTestId("source-open-details");
    const longButton = page
      .getByTestId("source-row")
      .filter({ hasText: longLabel })
      .getByTestId("source-open-details");

    await shortButton.hover();
    await expect(tooltip).toHaveCount(0);

    await fittingButton.hover();
    await expect(tooltip).toHaveCount(0);

    await longButton.hover();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(longLabel);

    await page.mouse.move(0, 0);
    await expect(tooltip).toHaveCount(0);

    await longButton.focus();
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText(longLabel);
  });
});
