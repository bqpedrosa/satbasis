import { expect, test } from "@playwright/test";
import type {
  Address,
  ChainStateUtxo,
  SelfTransferOutEvent,
  Source,
  UnknownBasisAcquisitionEvent,
} from "@satbasis/core";
import { LEDGER_EVENT_ID_NAMESPACE, makeLedgerEventId } from "@satbasis/core";
import {
  importStatement,
  type StoredPriceRow,
  seedLedgerRows,
  seedPreferences,
} from "./ledger-helpers";
import {
  acquisition,
  COLD_STORAGE,
  DAY_MS,
  DECEMBER_1,
  FEBRUARY_20,
  FEBRUARY_29,
  HOUR_MS,
  JANUARY_10,
  JANUARY_20,
  pendingOutflow,
  STRIKE_ACCOUNT,
  seedLedger,
  summaryOverflows,
  trackPortfolio,
  unknownBasis,
} from "./portfolio-helpers";
import { gotoSettled, reloadSettled } from "./settle";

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
  test("renders the realised figure of a log that holds a disposal", async ({
    page,
  }) => {
    await seedPreferences(page, { currency: "USD", lastBackupAt: Date.now() });
    await gotoSettled(page, "/");

    const realised = page.getByTestId("portfolio-realised");

    await expect(realised).toBeVisible();
    await expect(realised).toContainText("-$0.39");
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
});
