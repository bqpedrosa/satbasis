import { expect, type Page, test } from "@playwright/test";
import type { LedgerEvent } from "@satbasis/core";
import { boxOf, seedPreferences, skipDemoSeed } from "./ledger-helpers";
import {
  acquisition,
  COLD_STORAGE,
  FEBRUARY_20,
  JANUARY_10,
  JANUARY_20,
  STRIKE_ACCOUNT,
  seedLedger,
  summaryOverflows,
  unknownBasis,
} from "./portfolio-helpers";
import { gotoSettled, reloadSettled } from "./settle";

const disposal = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
  currency = "USD",
): LedgerEvent => ({
  id,
  type: "disposal",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: currency,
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
});

const summaryLedger = (): LedgerEvent[] => [
  acquisition("evt_summary_buy", JANUARY_10, 1_234_567, 123_456_789),
  disposal("evt_summary_sell", FEBRUARY_20, 234_567, 45_678_900),
];

type SummaryCardBox = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

const summaryCardBoxes = async (
  page: Page,
): Promise<[SummaryCardBox, SummaryCardBox, SummaryCardBox]> => {
  const boxes = await page.evaluate(() =>
    ["portfolio-gain", "portfolio-realised", "portfolio-change"].map(
      (testId) => {
        const card = document.querySelector(
          `[data-testid='${testId}']`,
        )?.parentElement;

        if (card === null || card === undefined) {
          throw new Error(`missing ${testId}`);
        }

        const box = card.getBoundingClientRect();

        return {
          left: box.left,
          right: box.right,
          top: box.top,
          bottom: box.bottom,
        };
      },
    ),
  );
  const [gain, realised, change] = boxes;

  if (gain === undefined || realised === undefined || change === undefined) {
    throw new Error("expected three summary cards");
  }

  return [gain, realised, change];
};

test.describe("portfolio card", () => {
  test("keeps every summary card's value and percentage inside its own box at narrow widths", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, summaryLedger());

    const viewports = [
      { width: 375, height: 667 },
      { width: 672, height: 800 },
      { width: 816, height: 800 },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);

      if (viewport.width < 768) {
        const toggle = page.getByTestId("cost-basis-disclosure");

        await expect(toggle).toBeVisible();
        if ((await toggle.getAttribute("aria-expanded")) === "false") {
          await toggle.click();
        }
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
      }

      if (viewport.width === 816) {
        await expect(
          page.locator('[data-slot="sidebar"][data-state]'),
        ).toHaveAttribute("data-state", "expanded");
      }

      await expect.poll(() => summaryOverflows(page)).toEqual([]);
    }
  });
  test("keeps the three summary cards three across at 1280x800", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, summaryLedger());

    await expect(page.getByTestId("portfolio-gain")).toBeVisible();
    await expect(page.getByTestId("portfolio-realised")).toBeVisible();
    await expect(page.getByTestId("portfolio-change")).toBeVisible();

    const [gain, realised, change] = await summaryCardBoxes(page);
    const sharedTop = Math.max(gain.top, realised.top, change.top);
    const sharedBottom = Math.min(gain.bottom, realised.bottom, change.bottom);

    expect(sharedBottom).toBeGreaterThan(sharedTop);
    expect(gain.left).toBeLessThan(realised.left);
    expect(realised.left).toBeLessThan(change.left);
  });
  test("folds cost basis and gains behind a disclosure below md and keeps them in flow from md", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(page, [
      acquisition("evt_recorded", JANUARY_10, 1_000_000, 20_000),
      unknownBasis("evt_estimated", JANUARY_20, 200_000),
      disposal("evt_disposal", FEBRUARY_20, 400_000, 30_000),
    ]);

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");

    const toggle = page.getByTestId("cost-basis-disclosure");
    const region = page.getByTestId("cost-basis-disclosure-region");

    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toContainText("Cost basis & P&L");
    await expect(region).toBeHidden();
    await expect(page.getByTestId("portfolio-value")).toBeVisible();
    await expect(page.getByTestId("portfolio-holdings")).toBeVisible();
    await expect(page.getByTestId("portfolio-change")).toBeVisible();
    await expect(page.getByTestId("portfolio-cost-basis")).toBeHidden();
    await expect(page.getByTestId("portfolio-gain")).toBeHidden();
    await expect(page.getByTestId("portfolio-realised")).toBeHidden();
    await expect(page.getByTestId("portfolio-display-valuation")).toBeHidden();

    await toggle.click();

    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(region).toBeVisible();
    await expect(page.getByTestId("portfolio-cost-basis")).toBeVisible();
    await expect(page.getByTestId("portfolio-cost-basis-known")).toBeVisible();
    await expect(
      page.getByTestId("portfolio-cost-basis-known-info"),
    ).toBeVisible();
    await expect(
      page.getByTestId("portfolio-cost-basis-estimated"),
    ).toBeVisible();
    await expect(
      page.getByTestId("portfolio-cost-basis-estimated-info"),
    ).toBeVisible();
    await expect(page.getByTestId("portfolio-display-valuation")).toBeVisible();
    await expect(page.getByTestId("portfolio-gain")).toBeVisible();
    await expect(page.getByTestId("portfolio-gain-btc")).toBeVisible();
    await expect(page.getByTestId("portfolio-gain-fx")).toBeVisible();
    await expect(page.getByTestId("portfolio-realised")).toBeVisible();

    for (const viewport of [
      { width: 768, height: 800 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      await expect(page.getByTestId("cost-basis-disclosure")).toHaveCount(0);
      await expect(page.getByTestId("portfolio-value")).toBeVisible();
      await expect(page.getByTestId("portfolio-cost-basis")).toBeVisible();
      await expect(
        page.getByTestId("portfolio-cost-basis-known"),
      ).toBeVisible();
      await expect(
        page.getByTestId("portfolio-cost-basis-estimated"),
      ).toBeVisible();
      await expect(
        page.getByTestId("portfolio-display-valuation"),
      ).toBeVisible();
      await expect(page.getByTestId("portfolio-gain")).toBeVisible();
      await expect(page.getByTestId("portfolio-realised")).toBeVisible();
      await expect(page.getByTestId("portfolio-change")).toBeVisible();
    }
  });
  test("collapses Breakdown and Warnings into summary rows below md and keeps the lg two-column grid", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_strike",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        acquisition(
          "evt_cold",
          FEBRUARY_20,
          500_000,
          15_000,
          "USD",
          "src_cold",
          "Cold storage",
        ),
      ],
      { sources: [STRIKE_ACCOUNT, COLD_STORAGE] },
    );

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");

    const breakdownToggle = page.getByTestId("breakdown-disclosure");
    const breakdownRegion = page.getByTestId("breakdown-disclosure-region");
    const warningsToggle = page.getByTestId("warnings-disclosure");
    const warningsRegion = page.getByTestId("warnings-disclosure-region");

    await expect(breakdownToggle).toBeVisible();
    await expect(breakdownToggle).toHaveAttribute("aria-expanded", "false");
    await expect(breakdownToggle).toHaveAttribute(
      "aria-controls",
      (await breakdownRegion.getAttribute("id")) ?? "",
    );
    await expect(breakdownToggle).toContainText("2 sources");
    await expect(breakdownRegion).toBeHidden();
    await expect(page.getByTestId("portfolio-breakdown")).toBeHidden();

    await expect(warningsToggle).toBeVisible();
    await expect(warningsToggle).toHaveAttribute("aria-expanded", "false");
    await expect(warningsToggle).toHaveAttribute(
      "aria-controls",
      (await warningsRegion.getAttribute("id")) ?? "",
    );
    await expect(warningsToggle).toContainText("2 warnings");
    await expect(warningsRegion).toBeHidden();
    await expect(page.getByTestId("portfolio-warnings")).toBeHidden();

    await breakdownToggle.click();

    await expect(breakdownToggle).toHaveAttribute("aria-expanded", "true");
    await expect(breakdownRegion).toBeVisible();
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(
      page.getByTestId("portfolio-breakdown").getByText("Strike"),
    ).toBeVisible();
    await expect(
      page.getByTestId("portfolio-breakdown").getByText("Cold storage"),
    ).toBeVisible();

    await warningsToggle.click();

    await expect(warningsToggle).toHaveAttribute("aria-expanded", "true");
    await expect(warningsRegion).toBeVisible();
    const warningLink = page
      .getByTestId("portfolio-warnings")
      .getByRole("link", {
        name: "No backup yet — export one to keep your ledger",
      });

    await expect(warningLink).toBeVisible();
    await expect(warningLink).toHaveAttribute("href", "/settings");

    for (const viewport of [
      { width: 1024, height: 800 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      await expect(page.getByTestId("breakdown-disclosure")).toHaveCount(0);
      await expect(page.getByTestId("warnings-disclosure")).toHaveCount(0);
      await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
      await expect(page.getByTestId("portfolio-warnings")).toBeVisible();
      const breakdownBox = await boxOf(page.getByTestId("portfolio-breakdown"));
      const warningsBox = await boxOf(page.getByTestId("portfolio-warnings"));

      expect(warningsBox.x).toBeGreaterThan(breakdownBox.x);
      expect(Math.abs(warningsBox.y - breakdownBox.y)).toBeLessThan(2);
    }
  });
  test("renders no warnings row below md and spans Breakdown across both lg columns when warnings are absent", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(page, [
      acquisition("evt_strike", JANUARY_10, 1_000_000, 20_000),
    ]);

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");

    await expect(page.getByTestId("breakdown-disclosure")).toBeVisible();
    await expect(page.getByTestId("warnings-disclosure")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-warnings")).toHaveCount(0);

    await page.setViewportSize({ width: 1024, height: 800 });
    await gotoSettled(page, "/");

    await expect(page.getByTestId("portfolio-warnings")).toHaveCount(0);
    await expect(page.getByTestId("breakdown-disclosure")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    const gridBox = await boxOf(page.getByTestId("portfolio-secondary-grid"));
    const breakdownBox = await boxOf(page.getByTestId("portfolio-breakdown"));

    expect(breakdownBox.x).toBeCloseTo(gridBox.x, 0);
    expect(breakdownBox.width).toBeCloseTo(gridBox.width, 0);
  });
});

test.describe("mobile Home Portfolio and Price tabs", () => {
  test("shows the tabs under the range selector on mobile and switches sections", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
      acquisition("evt_second", FEBRUARY_20, 500_000, 15_000),
    ]);

    const viewports = [
      { width: 375, height: 667 },
      { width: 412, height: 915 },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      const tablist = page.getByRole("tablist", { name: "Home section" });
      const portfolioTab = page.getByRole("tab", { name: "Portfolio" });
      const priceTab = page.getByRole("tab", { name: "Price" });
      const portfolioChart = page.locator(
        '[data-slot="chart"][aria-label="Portfolio value over the selected range"]',
      );
      const priceChart = page.locator(
        '[data-slot="chart"][aria-label="Bitcoin price over the selected range"]',
      );

      await expect(tablist).toBeVisible();

      const rangeBox = await boxOf(
        page.getByRole("group", { name: "Chart range" }),
      );
      const tablistBox = await boxOf(tablist);

      expect(tablistBox.y).toBeGreaterThanOrEqual(rangeBox.y + rangeBox.height);
      expect(tablistBox.y - (rangeBox.y + rangeBox.height)).toBeLessThanOrEqual(
        32,
      );

      await expect(portfolioTab).toHaveAttribute("aria-selected", "true");
      await expect(priceTab).toHaveAttribute("aria-selected", "false");
      await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
      await expect(portfolioChart).toBeVisible();
      await expect(page.getByTestId("price-spot")).toHaveCount(0);

      await priceTab.click();

      await expect(priceTab).toHaveAttribute("aria-selected", "true");
      await expect(portfolioTab).toHaveAttribute("aria-selected", "false");
      await expect(page.getByRole("tabpanel", { name: "Price" })).toBeVisible();
      await expect(page.getByTestId("portfolio-value")).toHaveCount(0);
      await expect(portfolioChart).toHaveCount(0);
      await expect(page.getByTestId("price-spot")).toBeVisible();
      await expect(page.getByTestId("price-spot")).toContainText("$");
      await expect(page.getByTestId("price-spot")).toBeInViewport({ ratio: 1 });
      await expect(priceChart).toBeVisible();
      await expect(priceChart).toBeInViewport({ ratio: 1 });

      const priceChartBox = await boxOf(priceChart);

      expect(priceChartBox.x).toBeGreaterThanOrEqual(0);
      expect(priceChartBox.x + priceChartBox.width).toBeLessThanOrEqual(
        viewport.width,
      );

      await portfolioTab.click();

      await expect(portfolioTab).toHaveAttribute("aria-selected", "true");
      await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
      await expect(portfolioChart).toBeVisible();
      await expect(page.getByTestId("price-spot")).toHaveCount(0);
    }
  });

  test("keeps the selected tab out of the URL and resets to Portfolio on load", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
    ]);

    await expect(page.getByRole("tab", { name: "Portfolio" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    await page.getByRole("button", { name: "1W" }).click();
    await expect(page).toHaveURL(/\?range=1W$/);
    await page.getByRole("tab", { name: "Price" }).click();

    const url = new URL(page.url());

    expect([...url.searchParams.keys()]).toEqual(["range"]);
    expect(url.searchParams.get("range")).toBe("1W");
    await expect(page.getByTestId("price-spot")).toBeVisible();

    await reloadSettled(page);

    await expect(page.getByRole("tab", { name: "Portfolio" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("portfolio-value")).toBeVisible();
    await expect(page.getByTestId("price-spot")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "1W" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("switches tabs from the keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await skipDemoSeed(page);
    await gotoSettled(page, "/");

    const portfolioTab = page.getByRole("tab", { name: "Portfolio" });
    const priceTab = page.getByRole("tab", { name: "Price" });

    await expect(
      page.getByRole("tablist", { name: "Home section" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "ALL" }).focus();
    await page.keyboard.press("Tab");
    await expect(portfolioTab).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await expect(priceTab).toBeFocused();
    await expect(priceTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("price-spot")).toBeVisible();

    await page.keyboard.press("Home");
    await expect(portfolioTab).toBeFocused();
    await expect(portfolioTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("portfolio-empty")).toBeVisible();

    await page.keyboard.press("End");
    await expect(priceTab).toBeFocused();
    await expect(priceTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("price-spot")).toBeVisible();

    await page.keyboard.press("ArrowLeft");
    await expect(portfolioTab).toBeFocused();
    await expect(portfolioTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("portfolio-empty")).toBeVisible();

    await portfolioTab.focus();
    await page.keyboard.press("Space");
    await expect(portfolioTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("portfolio-empty")).toBeVisible();

    await priceTab.focus();
    await page.keyboard.press("Enter");
    await expect(priceTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("price-spot")).toBeVisible();
  });

  test("shows no selector and stacks Portfolio before Price from md", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
    ]);

    const viewports = [
      { width: 768, height: 800 },
      { width: 1280, height: 800 },
    ];

    for (const viewport of viewports) {
      await page.setViewportSize(viewport);
      await gotoSettled(page, "/");

      await expect(page.getByTestId("portfolio-card")).toBeVisible();
      await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
      await expect(page.getByTestId("price-card")).toBeVisible();
      await expect(
        page.getByRole("tablist", { name: "Home section" }),
      ).toHaveCount(0);
      await expect(page.getByRole("tab")).toHaveCount(0);

      const portfolioBox = await boxOf(page.getByTestId("portfolio-card"));
      const breakdownBox = await boxOf(page.getByTestId("portfolio-breakdown"));
      const priceBox = await boxOf(page.getByTestId("price-card"));

      expect(portfolioBox.y).toBeLessThan(breakdownBox.y);
      expect(breakdownBox.y + breakdownBox.height).toBeLessThanOrEqual(
        priceBox.y,
      );
    }
  });
});
