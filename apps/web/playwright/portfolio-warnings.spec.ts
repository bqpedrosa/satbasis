import { expect, test } from "@playwright/test";
import type { SelfTransferInEvent } from "@satbasis/core";
import {
  importStatement,
  seedPreferences,
  skipDemoSeed,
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
  trackPortfolio,
  unknownBasis,
} from "./portfolio-helpers";
import { gotoSettled } from "./settle";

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

test.describe("portfolio card", () => {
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
  test("renders the portfolio failure state when the price request fails", async ({
    page,
  }) => {
    await gotoSettled(page, "/?priceError=1");

    await expect(page.getByTestId("portfolio-error")).toBeVisible();
  });
});
