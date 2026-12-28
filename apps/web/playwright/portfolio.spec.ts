import { expect, type Page, test } from "@playwright/test";
import type {
  AcquisitionEvent,
  Address,
  ChainStateUtxo,
  LedgerEvent,
  ReconciliationRecord,
  SelfTransferInEvent,
  SelfTransferOutEvent,
  Source,
  StatementRecord,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "@satbasis/core";
import {
  boxOf,
  importStatement,
  type StoredPriceRow,
  seedLedgerRows,
  seedPreferences,
  skipDemoSeed,
} from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";

const DAY_MS = 86_400_000;
const DECEMBER_1 = Date.UTC(2023, 11, 1);
const JANUARY_10 = Date.UTC(2024, 0, 10);
const JANUARY_20 = Date.UTC(2024, 0, 20);
const FEBRUARY_20 = Date.UTC(2024, 1, 20);
const FEBRUARY_29 = Date.UTC(2024, 1, 29);
const HOUR_MS = 3_600_000;

const acquisition = (
  id: string,
  occurredAt: number,
  sats: number,
  amountMinor: number,
  currency = "USD",
  sourceId: string | null = null,
  sourceLabel: string | null = null,
): AcquisitionEvent => ({
  id,
  type: "acquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: currency,
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor,
  basisProvenance: "recorded",
  classification: null,
});

const unknownBasis = (
  id: string,
  occurredAt: number,
  sats: number,
  sourceId: string | null = null,
  sourceLabel: string | null = null,
): UnknownBasisAcquisitionEvent => ({
  id,
  type: "unknownBasisAcquisition",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId,
  sourceLabel,
  counterparty: null,
  externalId: null,
  txid: null,
  amountMinor: null,
  basisProvenance: "unknown",
  classification: null,
});

const pendingOutflow = (
  id: string,
  occurredAt: number,
  sats: number,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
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
  pairingStatus: "pending",
  pairedEventId: null,
});

const pendingInflow = (
  id: string,
  occurredAt: number,
  sats: number,
): SelfTransferInEvent => ({
  id,
  type: "selfTransferIn",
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
  pairingStatus: "pending",
  pairedEventId: null,
});

const unpairedOutflow = (
  id: string,
  occurredAt: number,
  sats: number,
): SelfTransferOutEvent => ({
  id,
  type: "selfTransferOut",
  occurredAt,
  updatedAt: occurredAt,
  settlementCurrency: "USD",
  sats,
  feeSats: null,
  description: null,
  note: null,
  sourceId: "src_kept",
  sourceLabel: "Strike",
  counterparty: null,
  externalId: null,
  txid: null,
  pairingStatus: "unpaired",
  pairedEventId: null,
});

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

const summaryOverflows = (page: Page) =>
  page.evaluate(() => {
    const testIds = [
      "portfolio-gain",
      "portfolio-realised",
      "portfolio-change",
    ];

    return testIds.flatMap((testId) => {
      const row =
        document.querySelector(`[data-testid='${testId}']`) ??
        (testId === "portfolio-realised"
          ? document.querySelector("[data-testid='portfolio-realised-absent']")
          : null);
      const card = row?.parentElement ?? null;

      if (row === null || card === null) {
        return [`${testId}: missing`];
      }

      const cardBox = card.getBoundingClientRect();

      return Array.from(row.querySelectorAll("span")).flatMap((figure) => {
        const box = figure.getBoundingClientRect();
        const inside =
          box.left >= cardBox.left &&
          box.right <= cardBox.right &&
          box.top >= cardBox.top &&
          box.bottom <= cardBox.bottom;

        return inside
          ? []
          : [`${testId}: ${figure.textContent ?? ""} crosses its card box`];
      });
    });
  });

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

const STORED_SERIES_ROW: StoredPriceRow = {
  currency: "USD",
  points: [
    { timestamp: JANUARY_10, price: 60_000 },
    { timestamp: FEBRUARY_20, price: 50_000 },
  ],
  fetchedAt: FEBRUARY_29,
  spotTimestamp: FEBRUARY_20,
};

const EURO_ACCOUNT: Source = {
  id: "src_eur",
  kind: "strike",
  label: "Euro account",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const DOLLAR_ACCOUNT: Source = {
  id: "src_usd",
  kind: "strike",
  label: "Dollar account",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const STRIKE_ACCOUNT: Source = {
  id: "src_kept",
  kind: "strike",
  label: "Strike",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const COLD_STORAGE: Source = {
  id: "src_cold",
  kind: "wallet",
  label: "Cold storage",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const BLUE_WALLET: Source = {
  id: "src_blue",
  kind: "wallet",
  label: "Blue Wallet",
  status: "active",
  lastSyncedAt: FEBRUARY_20,
  lastError: null,
  createdAt: JANUARY_10,
  updatedAt: FEBRUARY_20,
};

const seedLedger = (
  page: Page,
  events: readonly LedgerEvent[],
  {
    sources = [],
    prices = [],
    statements = [],
    reconciliations = [],
    reloadPath = "/",
  }: {
    sources?: readonly Source[];
    prices?: readonly StoredPriceRow[];
    statements?: readonly StatementRecord[];
    reconciliations?: readonly ReconciliationRecord[];
    reloadPath?: string;
  } = {},
) =>
  seedLedgerRows(page, {
    sources,
    events,
    prices,
    statements,
    reconciliations,
    reloadPath,
  });

const trackPortfolio = (page: Page) => {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const portfolioRequests: string[] = [];
  const priceRequests: string[] = [];

  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") {
      consoleErrors.push(message.text());
    }
  });
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/portfolio")) {
      portfolioRequests.push(request.url());
    }

    if (request.url().includes("/api/v1/price/series")) {
      priceRequests.push(request.url());
    }
  });

  return { pageErrors, consoleErrors, portfolioRequests, priceRequests };
};

const priceCurrencies = (requests: readonly string[]): string[] =>
  requests
    .map((url) => new URL(url).searchParams.get("currency"))
    .filter((currency): currency is string => currency !== null);

test.describe("portfolio card", () => {
  test("renders the figures derived from the local ledger and drives the range", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
      acquisition("evt_second", FEBRUARY_20, 500_000, 15_000),
    ]);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "0.01500000 BTC",
    );
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "1,500,000 sats",
    );
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$350.00",
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$572.50");
    await expect(page.getByTestId("portfolio-change")).toBeVisible();
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(page.getByTestId("portfolio-warnings")).toBeVisible();

    const ticks = page
      .getByTestId("portfolio-card")
      .locator("[data-chart] .recharts-cartesian-axis-tick-value");
    const allTicks = await ticks.allTextContents();
    const gainBefore = await page.getByTestId("portfolio-gain").textContent();
    const changeBefore = await page
      .getByTestId("portfolio-change")
      .textContent();

    expect(allTicks.length).toBeGreaterThan(0);

    await page.getByRole("button", { name: "1W" }).click();

    await expect(page).toHaveURL(/\?range=1W$/);
    await expect(page.getByRole("button", { name: "1W" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect.poll(() => ticks.allTextContents()).not.toEqual(allTicks);
    await expect
      .poll(() => page.getByTestId("portfolio-change").textContent())
      .not.toBe(changeBefore);
    await expect
      .poll(() => page.getByTestId("portfolio-gain").textContent())
      .toBe(gainBefore);

    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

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

  test("renders the realised figure of a log that holds a disposal", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await gotoSettled(page, "/");

    const realised = page.getByTestId("portfolio-realised");

    await expect(realised).toBeVisible();
    await expect(realised).toContainText("-$13.59");
    await expect(realised.locator("..")).toContainText("Realised P&L");
    await expect(page.getByTestId("portfolio-realised-absent")).toHaveCount(0);
  });

  test("names the time the price behind the value was struck at", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
      acquisition("evt_second", FEBRUARY_20, 500_000, 15_000),
    ]);

    const head = new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(FEBRUARY_29);
    const freshness = page.getByTestId("portfolio-freshness");

    await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
    await expect(freshness).toBeVisible();
    await expect(freshness).toContainText(head);
  });

  test("captions the unknown basis of a local ledger", async ({ page }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_recorded", JANUARY_10, 1_000_000, 20_000),
      unknownBasis("evt_estimated", JANUARY_20, 200_000),
      unknownBasis("evt_unknown", DECEMBER_1, 400_000),
    ]);

    const coverage = page.getByTestId("portfolio-coverage");

    await expect(coverage).toBeVisible();
    await expect(coverage).toContainText("400,000 sats with no known basis");
    await expect(page.getByTestId("portfolio-estimated-by-source")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$663.00");

    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("attributes a basis-less lot to its stored source in the breakdown", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        unknownBasis(
          "evt_blue",
          JANUARY_20,
          100_000,
          "src_blue",
          "Blue Wallet",
        ),
      ],
      { sources: [BLUE_WALLET], prices: [STORED_SERIES_ROW] },
    );

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(breakdown).toContainText("Blue Wallet");
    await expect(breakdown).toContainText("100,000 sats");
    await expect(breakdown).toContainText(
      "100,000 sats with no recorded basis · $61.50",
    );
    await expect(
      breakdown.getByText("Unknown basis", { exact: true }),
    ).toHaveCount(0);

    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("values a EUR log in the USD preference converted, with no caption", async ({
    page,
  }) => {
    const { pageErrors, consoleErrors, portfolioRequests, priceRequests } =
      trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_eur", JANUARY_10, 1_000_000, 20_000, "EUR"),
    ]);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$615.00");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$220.00",
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$395.00");
    await expect(page.getByTestId("portfolio-breakdown")).toContainText(
      "$615.00",
    );
    await expect(page.getByTestId("portfolio-currency-caption")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-currency")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toContainText("$");

    expect(priceCurrencies(priceRequests)).toContain("USD");
    expect(portfolioRequests).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("shows EUR figures under an EUR preference and converts them under USD", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      if (window.sessionStorage.getItem("seeded-pref") === null) {
        window.localStorage.setItem(
          "zk-sats.preferences",
          JSON.stringify({ currency: "EUR", lastBackupAt: null }),
        );
        window.sessionStorage.setItem("seeded-pref", "1");
      }
    });
    await seedLedger(page, [
      acquisition("evt_eur", JANUARY_10, 1_000_000, 20_000, "EUR"),
    ]);

    await expect(page.getByTestId("portfolio-gain")).toContainText("+€353.50");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "€200.00",
    );
    await expect(page.getByTestId("portfolio-currency-caption")).toHaveCount(0);

    await page.evaluate(() => {
      window.localStorage.setItem(
        "zk-sats.preferences",
        JSON.stringify({ currency: "USD", lastBackupAt: null }),
      );
    });
    await reloadSettled(page);

    await expect(page.getByTestId("portfolio-gain")).toContainText("+$395.00");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$220.00",
    );
    await expect(page.getByTestId("portfolio-currency-caption")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toContainText("$");
  });

  test("renders a log recorded in two currencies converted in the preference", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_eur", JANUARY_10, 1_000_000, 20_000, "EUR"),
      acquisition("evt_usd", FEBRUARY_20, 500_000, 15_000),
    ]);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$922.50");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$370.00",
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$552.50");
    await expect(page.getByTestId("portfolio-currency")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-currency-caption")).toHaveCount(0);

    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders each source row in the preference currency summing to the headline", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests, priceRequests } =
      trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_eur",
          JANUARY_10,
          1_000_000,
          50_000,
          "EUR",
          "src_eur",
          "Euro account",
        ),
        acquisition(
          "evt_usd",
          FEBRUARY_20,
          500_000,
          30_000,
          "USD",
          "src_usd",
          "Dollar account",
        ),
      ],
      { sources: [EURO_ACCOUNT, DOLLAR_ACCOUNT] },
    );

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(breakdown).toContainText("Euro account");
    await expect(breakdown).toContainText("$615.00");
    await expect(breakdown).toContainText("Dollar account");
    await expect(breakdown).toContainText("$307.50");
    await expect(page.getByTestId("portfolio-gain")).toContainText("+$72.50");
    await expect(page.getByTestId("portfolio-currency")).toHaveCount(0);
    expect(priceCurrencies(priceRequests)).toContain("USD");
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders a mixed EUR/USD log entirely in EUR with splits summing to their totals", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "EUR", lastBackupAt: null });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_eur",
          JANUARY_10,
          1_000_000,
          20_000,
          "EUR",
          "src_eur",
          "Euro account",
        ),
        acquisition(
          "evt_usd",
          FEBRUARY_20,
          500_000,
          22_000,
          "USD",
          "src_usd",
          "Dollar account",
        ),
        unknownBasis(
          "evt_blue",
          JANUARY_20,
          200_000,
          "src_blue",
          "Blue Wallet",
        ),
      ],
      { sources: [EURO_ACCOUNT, DOLLAR_ACCOUNT, BLUE_WALLET] },
    );

    await expect(page.getByTestId("portfolio-value")).toHaveText("€940.95");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "€508.90",
    );
    await expect(page.getByTestId("portfolio-cost-basis-known")).toHaveText(
      "Known €400.00",
    );
    await expect(page.getByTestId("portfolio-cost-basis-estimated")).toHaveText(
      "Estimated €108.90",
    );
    await expect(page.getByTestId("portfolio-gain")).toContainText("+€432.05");
    await expect(page.getByTestId("portfolio-gain-btc")).toHaveText(
      "BTC component +€448.71",
    );
    await expect(page.getByTestId("portfolio-gain-fx")).toHaveText(
      "FX impact -€16.66",
    );
    await expect(page.getByTestId("portfolio-display-valuation")).toBeVisible();
    await expect(page.getByTestId("portfolio-estimated-by-source")).toHaveCount(
      0,
    );

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(breakdown).toContainText("Euro account");
    await expect(breakdown).toContainText("€553.50");
    await expect(breakdown).toContainText("Dollar account");
    await expect(breakdown).toContainText("€276.75");
    await expect(breakdown).toContainText("Blue Wallet");
    await expect(breakdown).toContainText("€110.70");
    await expect(page.getByTestId("portfolio-currency-caption")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-currency")).toHaveCount(0);

    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("breaks down lots that name no stored source and links the pending outflow", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_recorded", JANUARY_10, 1_000_000, 20_000),
      pendingOutflow("evt_pending", JANUARY_20, 300_000),
    ]);

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(breakdown).toBeVisible();
    await expect(breakdown).toContainText("Unknown source");
    await expect(breakdown).toContainText("1,000,000 sats");

    const warning = page.getByRole("link", {
      name: "1 outgoing transfer is still counted as yours",
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/activity");

    await warning.click();

    await expect(page).toHaveURL(/\/activity$/);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("counts the pending-double-count warning in the collapsed mobile Warnings disclosure", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_buy",
          JANUARY_10,
          500_000,
          10_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        pendingOutflow("evt_pending_out", JANUARY_20, 300_000),
        pendingInflow("evt_pending_in", JANUARY_20 + HOUR_MS, 150_000),
      ],
      { sources: [STRIKE_ACCOUNT] },
    );

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");

    const warningsToggle = page.getByTestId("warnings-disclosure");
    const warningsRegion = page.getByTestId("warnings-disclosure-region");
    const warningText =
      "1 unresolved incoming transfer lot may be double-counted with 150,000 sats";

    await expect(warningsToggle).toHaveAttribute("aria-expanded", "false");
    await expect(warningsToggle).toContainText("3 warnings");
    await expect(warningsRegion).toBeHidden();
    await expect(page.getByRole("link", { name: warningText })).toBeHidden();

    await warningsToggle.click();

    await expect(warningsToggle).toHaveAttribute("aria-expanded", "true");
    await expect(warningsRegion).toBeVisible();
    await expect(
      warningsRegion.getByRole("link", { name: warningText }),
    ).toHaveAttribute("href", "/activity");
    await expect(page.getByRole("link", { name: warningText })).toHaveCount(1);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("keeps the pending-double-count warning after importing a send and receive with no transaction hash", async ({
    page,
  }) => {
    const header =
      "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash";
    const sendStatement = [
      header,
      "a1111111-1111-4111-8111-111111111111,Jun 02 2023 12:00:00,Completed,Send,,,-0.00200000,,,,",
    ].join("\n");
    const receiveStatement = [
      header,
      "a2222222-2222-4222-8222-222222222222,Jun 02 2023 12:05:00,Completed,Receive,,,0.00150000,,,,",
    ].join("\n");

    await skipDemoSeed(page);
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await gotoSettled(page, "/sources");
    await importStatement(page, "send.csv", sendStatement, "Send exchange", 1);
    await importStatement(
      page,
      "receive.csv",
      receiveStatement,
      "Receive exchange",
      1,
      { asNewAccount: true },
    );

    await gotoSettled(page, "/");

    const warning = page.getByRole("link", {
      name: "1 unresolved incoming transfer lot may be double-counted with 150,000 sats",
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/activity");
    await expect(
      page.getByRole("link", {
        name: "1 outgoing transfer is still counted as yours",
      }),
    ).toBeVisible();
  });

  test("links a breakdown subline to the filtered Activity entries for its origin ids", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        {
          ...unknownBasis(
            "evt_origin",
            JANUARY_10,
            200_000,
            "src_kept",
            "Strike",
          ),
          description: "origin receipt",
        },
        {
          ...unknownBasis(
            "evt_other",
            JANUARY_20,
            300_000,
            "src_blue",
            "Blue Wallet",
          ),
          description: "other receipt",
        },
      ],
      { sources: [STRIKE_ACCOUNT, BLUE_WALLET] },
    );

    const breakdown = page.getByTestId("portfolio-breakdown");
    const strikeRow = breakdown.locator("li").filter({ hasText: "Strike" });
    const subline = strikeRow.getByRole("link", {
      name: /with no recorded basis/,
    });

    await expect(subline).toBeVisible();
    await expect(subline).toHaveAttribute(
      "href",
      "/activity?ids=evt_origin&basis=noRecordedBasis",
    );
    await subline.click();

    await expect(page).toHaveURL(
      /\/activity\?ids=evt_origin&basis=noRecordedBasis$/,
    );
    const rows = page.getByTestId("activity-row");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("origin receipt");
    await expect(page.getByTestId("activity-table")).not.toContainText(
      "other receipt",
    );
    await expect(page.getByTestId("activity-basis-filter")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("warns when the last backup is three days old and links to settings", async ({
    page,
  }) => {
    await seedPreferences(page, {
      currency: "USD",
      lastBackupAt: Date.now() - 3 * DAY_MS,
    });

    await gotoSettled(page, "/");

    const warning = page.getByRole("link", {
      name: "Last backup was 3 days ago",
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/settings");

    await warning.click();

    await expect(page).toHaveURL(/\/settings$/);
  });

  test("warns that a failing source could not be synced and links to sources", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });

    await gotoSettled(page, "/");

    const warning = page.getByRole("link", {
      name: "Passport could not be synced",
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/sources");

    await warning.click();

    await expect(page).toHaveURL(/\/sources$/);
  });

  test("names a missing backup instead of counting zero days", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_backup_warning", DECEMBER_1, 100_000, 1_000),
    ]);

    await page.waitForFunction(
      () =>
        document.querySelector(
          '[data-testid="portfolio-warnings"] a[href="/settings"]',
        ) !== null,
    );

    const warning = page.getByRole("link", { name: "No backup yet" });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/settings");
    await expect(page.getByText("Last backup was 0 days ago")).toHaveCount(0);
  });

  test("renders the empty state for an empty local log", async ({ page }) => {
    await skipDemoSeed(page);

    await gotoSettled(page, "/");

    const settled = page
      .getByTestId("mock-start-error")
      .or(page.getByTestId("portfolio-empty"));

    await expect(
      settled,
      "the mocked app never rendered: the mock worker did not start, and the page did not say so",
    ).toBeVisible();
    await expect(page.getByTestId("mock-start-error")).toHaveCount(0);

    await expect(page.getByTestId("portfolio-empty")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Add a source" }),
    ).toBeVisible();
    await expect(page.getByTestId("portfolio-card")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-breakdown")).toHaveCount(0);
    await expect(page.getByTestId("portfolio-warnings")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toBeVisible();
  });

  test("C10 — values the stack from the stored series when the price route fails", async ({
    page,
  }) => {
    const priceStatuses: number[] = [];

    page.on("response", (response) => {
      if (response.url().includes("/api/v1/price/series")) {
        priceStatuses.push(response.status());
      }
    });

    const priceFailures = () =>
      priceStatuses.filter((status) => status === 502).length;

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        acquisition("evt_first", JANUARY_10, 1_000_000, 20_000),
        acquisition("evt_second", FEBRUARY_20, 500_000, 15_000),
      ],
      { prices: [STORED_SERIES_ROW], reloadPath: "/?priceError=1" },
    );

    const head = new Intl.DateTimeFormat("en", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(FEBRUARY_20);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$750.00");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "$350.00",
    );
    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(page.getByTestId("portfolio-freshness")).toContainText(head);
    await expect(page.getByTestId("portfolio-error")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toHaveText("$50,000.00");

    const failuresBeforeReload = priceFailures();

    expect(failuresBeforeReload).toBeGreaterThan(0);

    await reloadSettled(page);

    await expect(page.getByTestId("portfolio-value")).toHaveText("$750.00");
    await expect(page.getByTestId("portfolio-freshness")).toContainText(head);
    await expect(page.getByTestId("portfolio-error")).toHaveCount(0);
    await expect(page.getByTestId("price-spot")).toHaveText("$50,000.00");
    expect(priceFailures()).toBeGreaterThan(failuresBeforeReload);
  });

  test("renders the explained statement-lag warning, corrected figures and dual sats together", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_lag_buy_one",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        acquisition(
          "evt_lag_buy_two",
          JANUARY_10,
          500_000,
          10_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        unknownBasis(
          "evt_lag_receipt_one",
          FEBRUARY_20 + HOUR_MS,
          300_000,
          "src_cold",
          "Cold storage",
        ),
        unknownBasis(
          "evt_lag_receipt_two",
          FEBRUARY_20 + 2 * HOUR_MS,
          400_000,
          "src_cold",
          "Cold storage",
        ),
      ],
      {
        sources: [STRIKE_ACCOUNT, COLD_STORAGE],
        statements: [
          {
            sourceId: "src_kept",
            fileName: "statement.csv",
            format: "strike",
            importedAt: FEBRUARY_20,
            period: { from: JANUARY_10, to: FEBRUARY_20 },
            unrecognisedRows: [],
          },
        ],
        reconciliations: [
          {
            sourceId: "src_kept",
            checkedAt: FEBRUARY_29,
            ledgerSats: 1_500_000,
            currentSats: 800_000,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 800_000,
            stacks: [],
            exchangeDeposits: [],
          },
        ],
      },
    );

    const checkedWarning = new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(FEBRUARY_29);
    const checkedObserved = new Intl.DateTimeFormat("en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(FEBRUARY_29);

    const warning = page.getByRole("link", {
      name: `Strike: 700,000 sats checked ${checkedWarning} are assumed to be a statement-lagged movement`,
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/sources");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "1,500,000 sats",
    );
    await expect(page.getByTestId("portfolio-holdings")).not.toContainText(
      "2,200,000 sats",
    );

    const breakdown = page.getByTestId("portfolio-breakdown");
    const strikeRow = breakdown.locator("li").filter({ hasText: "Strike" });
    const walletRow = breakdown
      .locator("li")
      .filter({ hasText: "Cold storage" });

    await expect(strikeRow).toContainText("800,000 sats (canonical)");
    await expect(strikeRow).toContainText(
      `Observed 800,000 sats \u00b7 checked ${checkedObserved}`,
    );
    await expect(walletRow).toContainText("700,000 sats");
    await expect(page.getByTestId("portfolio-estimated-by-source")).toHaveCount(
      0,
    );
    await expect(page.getByTestId("portfolio-coverage")).toHaveCount(0);

    await warning.click();

    await expect(page).toHaveURL(/\/sources$/);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders the unexplained statement-lag warning, counted headline and no held Strike value together", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);
    const checkedAfterHead = FEBRUARY_29 + 4 * DAY_MS;

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_unexplained_buy_one",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        acquisition(
          "evt_unexplained_buy_two",
          JANUARY_10,
          500_000,
          10_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        unknownBasis(
          "evt_unexplained_receipt",
          FEBRUARY_20 + HOUR_MS,
          100_000,
          "src_cold",
          "Cold storage",
        ),
      ],
      {
        sources: [STRIKE_ACCOUNT, COLD_STORAGE],
        reconciliations: [
          {
            sourceId: "src_kept",
            checkedAt: checkedAfterHead,
            ledgerSats: 1_500_000,
            currentSats: 0,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 0,
            stacks: [],
            exchangeDeposits: [],
          },
        ],
      },
    );

    const checkedWarning = new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(checkedAfterHead);

    const warning = page.getByRole("link", {
      name: `Strike: 1,500,000 sats checked ${checkedWarning} are not counted in the totals until a statement or a fresh check explains them`,
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/sources");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "100,000 sats",
    );
    await expect(page.getByTestId("portfolio-holdings")).not.toContainText(
      "1,600,000 sats",
    );
    await expect(page.getByTestId("portfolio-value")).toHaveText("$61.50");

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(
      breakdown.locator("li").filter({ hasText: "Strike" }),
    ).toHaveCount(0);
    await expect(
      breakdown.locator("li").filter({ hasText: "Cold storage" }),
    ).toContainText("100,000 sats");
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("warns an unreconciled exchange statement after the latest period end and counts it in the mobile Warnings disclosure", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_unreconciled_buy",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        unknownBasis(
          "evt_unreconciled_receipt_one",
          FEBRUARY_20 + HOUR_MS,
          300_000,
          "src_cold",
          "Cold storage",
        ),
        unknownBasis(
          "evt_unreconciled_receipt_two",
          FEBRUARY_20 + 2 * HOUR_MS,
          400_000,
          "src_cold",
          "Cold storage",
        ),
      ],
      {
        sources: [STRIKE_ACCOUNT, COLD_STORAGE],
        statements: [
          {
            sourceId: "src_kept",
            fileName: "statement.csv",
            format: "strike",
            importedAt: FEBRUARY_20,
            period: { from: JANUARY_10, to: FEBRUARY_20 },
            unrecognisedRows: [],
          },
        ],
      },
    );

    const warningText =
      "Strike: 700,000 sats received after the latest statement have no recorded reconciliation — the statement may lag, so run a check in Sources";
    const warning = page.getByRole("link", { name: warningText });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/sources");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "1,700,000 sats",
    );

    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/");

    const warningsToggle = page.getByTestId("warnings-disclosure");
    const warningsRegion = page.getByTestId("warnings-disclosure-region");

    await expect(warningsToggle).toHaveAttribute("aria-expanded", "false");
    await expect(warningsToggle).toContainText("3 warnings");
    await expect(warningsRegion).toBeHidden();

    await warningsToggle.click();

    await expect(warningsToggle).toHaveAttribute("aria-expanded", "true");
    await expect(warningsRegion).toBeVisible();
    await expect(
      warningsRegion.getByRole("link", { name: warningText }),
    ).toHaveAttribute("href", "/sources");
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("shows no unreconciled statement-lag warning when no wallet receipt follows the period end", async ({
    page,
  }) => {
    const { pageErrors } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_reconciled_buy",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        unknownBasis(
          "evt_early_receipt",
          FEBRUARY_20 - HOUR_MS,
          700_000,
          "src_cold",
          "Cold storage",
        ),
      ],
      {
        sources: [STRIKE_ACCOUNT, COLD_STORAGE],
        statements: [
          {
            sourceId: "src_kept",
            fileName: "statement.csv",
            format: "strike",
            importedAt: FEBRUARY_20,
            period: { from: JANUARY_10, to: FEBRUARY_20 },
            unrecognisedRows: [],
          },
        ],
      },
    );

    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "1,700,000 sats",
    );
    await expect(
      page.getByRole("link", { name: /received after the latest statement/ }),
    ).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });

  test("shows Change over range matching the Bitcoin price change when an unexplained check sits inside the 1D window", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);
    const head = FEBRUARY_29;
    const windowStart = head - DAY_MS;
    const checkedAt = windowStart + HOUR_MS;

    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_window_buy_one",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        acquisition(
          "evt_window_buy_two",
          JANUARY_10,
          500_000,
          10_000,
          "USD",
          "src_kept",
          "Strike",
        ),
      ],
      {
        sources: [STRIKE_ACCOUNT],
        reconciliations: [
          {
            sourceId: "src_kept",
            checkedAt,
            ledgerSats: 1_500_000,
            currentSats: 800_000,
            pendingSats: 0,
            reservedSats: 0,
            outgoingSats: 0,
            availableSats: 800_000,
            stacks: [],
            exchangeDeposits: [],
          },
        ],
        reloadPath: "/?range=1D",
      },
    );

    const checkedWarning = new Intl.DateTimeFormat("en", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(checkedAt);
    const warning = page.getByRole("link", {
      name: `Strike: 700,000 sats checked ${checkedWarning} are not counted in the totals until a statement or a fresh check explains them`,
    });

    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute("href", "/sources");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "800,000 sats",
    );
    await expect(page.getByTestId("portfolio-value")).toHaveText("$492.00");
    await expect(page.getByTestId("price-change")).toHaveText("+0.04%");
    await expect(page.getByTestId("portfolio-change")).toContainText("+0.04%");

    const strikeRow = page
      .getByTestId("portfolio-breakdown")
      .locator("li")
      .filter({ hasText: "Strike" });

    await expect(strikeRow).toContainText("800,000 sats (counted)");
    await expect(strikeRow).toContainText("Observed 800,000 sats");
    await expect(strikeRow).toContainText("700,000 sats not counted");
    expect(await summaryOverflows(page)).toEqual([]);

    const layout = await page.evaluate(() => {
      const box = (testId: string) => {
        const rect = document
          .querySelector(`[data-testid='${testId}']`)
          ?.getBoundingClientRect();

        return rect === undefined
          ? null
          : {
              top: rect.top + window.scrollY,
              bottom: rect.bottom + window.scrollY,
            };
      };

      return {
        card: box("portfolio-card"),
        breakdown: box("portfolio-breakdown"),
        warnings: box("portfolio-warnings"),
      };
    });
    const chartBox = await page
      .getByLabel("Portfolio value over the selected range")
      .boundingBox();

    if (
      layout.card === null ||
      layout.breakdown === null ||
      layout.warnings === null
    ) {
      throw new Error("expected the portfolio cards to lay out");
    }

    expect(layout.card.bottom).toBeLessThanOrEqual(
      Math.min(layout.breakdown.top, layout.warnings.top),
    );
    expect(chartBox?.height).toBe(256);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("shows each source's sats from its own lots after an unpaired outflow at another source", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(
      page,
      [
        acquisition(
          "evt_strike_buy",
          JANUARY_10,
          1_000_000,
          20_000,
          "USD",
          "src_kept",
          "Strike",
        ),
        acquisition(
          "evt_cold_buy",
          JANUARY_20,
          500_000,
          15_000,
          "USD",
          "src_cold",
          "Cold storage",
        ),
        unpairedOutflow("evt_out_unpaired", FEBRUARY_20, 1_500_000),
      ],
      { sources: [STRIKE_ACCOUNT, COLD_STORAGE], prices: [STORED_SERIES_ROW] },
    );

    await expect(page.getByTestId("portfolio-value")).toHaveText("$307.50");
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "500,000 sats",
    );

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(
      breakdown.locator("li").filter({ hasText: "Cold storage" }),
    ).toContainText("500,000 sats");
    await expect(
      breakdown.locator("li").filter({ hasText: "Cold storage" }),
    ).toContainText("$307.50");
    await expect(
      breakdown.locator("li").filter({ hasText: "Strike" }),
    ).toHaveCount(0);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("renders the portfolio failure state when the price request fails", async ({
    page,
  }) => {
    await gotoSettled(page, "/?priceError=1");

    await expect(page.getByTestId("portfolio-error")).toBeVisible();
  });

  test("connects a previously scanned wallet receipt to a newly imported exchange outflow without a rescan or manual pairing", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    const blockTime = Date.UTC(2023, 5, 2, 13, 0, 0);
    const txid = "cc".repeat(32);
    const receiptId = makeLedgerEventId(
      LEDGER_EVENT_ID_NAMESPACE.wallet,
      `${txid}:0`,
    );
    const address: Address = {
      id: `${COLD_STORAGE.id}:0:0`,
      walletId: COLD_STORAGE.id,
      chain: 0,
      index: 0,
      address: "bc1qportfolio624exampleaddressxxxxxxxxxxxxxxxxxxxx",
      derivationPath: "m/84'/0'/0'/0/0",
      used: true,
    };
    const output: ChainStateUtxo = {
      id: `${COLD_STORAGE.id}:${txid}:0`,
      walletId: COLD_STORAGE.id,
      addressId: address.id,
      txid,
      vout: 0,
      valueSats: 100_000,
      blockHeight: 800_000,
      blockTime,
      linkedEventId: receiptId,
      spentByTxid: null,
      spentBlockHeight: null,
      spentBlockTime: null,
      spentFeeSats: null,
    };
    const receipt: UnknownBasisAcquisitionEvent = {
      id: receiptId,
      type: "unknownBasisAcquisition",
      occurredAt: blockTime,
      updatedAt: blockTime,
      settlementCurrency: "EUR",
      sats: 100_000,
      feeSats: null,
      description: null,
      note: null,
      sourceId: COLD_STORAGE.id,
      sourceLabel: COLD_STORAGE.label,
      counterparty: null,
      externalId: `${txid}:0`,
      txid,
      amountMinor: null,
      basisProvenance: "unknown",
      classification: null,
    };
    const statement = [
      "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash",
      "d1111111-1111-4111-8111-111111111111,Jun 01 2023 09:00:00,Completed,Purchase,-100.00,,0.00200000,,,50000.00,",
      `d2222222-2222-4222-8222-222222222222,Jun 02 2023 12:00:00,Completed,Send,,,-0.00100000,,,,${txid}`,
    ].join("\n");

    await seedPreferences(page, { lastBackupAt: Date.now() });
    await seedLedgerRows(page, {
      sources: [COLD_STORAGE],
      events: [receipt],
      addresses: [address],
      utxos: [output],
    });

    await gotoSettled(page, "/sources");
    await importStatement(page, "strike.csv", statement, "Strike", 2);

    await gotoSettled(page, "/");

    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "0.00200000 BTC",
    );
    await expect(page.getByTestId("portfolio-holdings")).toContainText(
      "200,000 sats",
    );
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "€100.00",
    );
    await expect(page.getByTestId("portfolio-coverage")).toHaveCount(0);
  });

  test("cost-basis definitions show in a tooltip without moving the breakdown below the card", async ({
    page,
  }) => {
    const { pageErrors, portfolioRequests } = trackPortfolio(page);

    await seedPreferences(page, { currency: "USD", lastBackupAt: null });
    await seedLedger(page, [
      acquisition("evt_recorded", JANUARY_10, 1_000_000, 20_000),
      unknownBasis("evt_estimated", JANUARY_20, 200_000),
    ]);
    await gotoSettled(page, "/");

    const breakdown = page.getByTestId("portfolio-breakdown");

    await expect(breakdown).toBeVisible();
    await expect(page.getByTestId("portfolio-cost-basis-known")).toBeVisible();
    await expect(
      page.getByTestId("portfolio-cost-basis-estimated"),
    ).toBeVisible();
    await expect(page.getByTestId("portfolio-display-valuation")).toBeVisible();
    const breakdownBox = () =>
      page.evaluate(() => {
        const rect = document
          .querySelector("[data-testid='portfolio-breakdown']")
          ?.getBoundingClientRect();

        return rect === undefined
          ? null
          : {
              x: rect.x,
              y: rect.y + window.scrollY,
              width: rect.width,
              height: rect.height,
            };
      });
    const before = await breakdownBox();
    expect(before).not.toBeNull();
    const awaitTooltipText = async (needle: string): Promise<string> => {
      await page.waitForFunction(
        (text) =>
          document
            .querySelector("[data-slot='tooltip-content']")
            ?.textContent?.includes(text) ?? false,
        needle,
        { polling: 100, timeout: 5_000 },
      );

      return page.evaluate(
        () =>
          document.querySelector("[data-slot='tooltip-content']")
            ?.textContent ?? "",
      );
    };

    await page.getByTestId("portfolio-cost-basis-estimated-info").hover();
    expect(
      await awaitTooltipText(
        "price at receipt for lots with no recorded basis",
      ),
    ).toContain("derived at read and never written");
    expect(await breakdownBox()).toEqual(before);
    await page.getByTestId("portfolio-cost-basis-known-info").hover();
    expect(await awaitTooltipText("recorded statement basis")).toContain(
      "basis carried across a pair",
    );
    expect(await breakdownBox()).toEqual(before);
    expect(portfolioRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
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
