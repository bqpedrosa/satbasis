import { expect, type Page, test } from "@playwright/test";
import {
  addWallet,
  importStatement,
  seedPreferences,
  skipDemoSeed,
} from "./ledger-helpers";
import { gotoSettled } from "./settle";

const HEADER =
  "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash";

const SEND_TXID = "9f".repeat(32);

const HISTORY_STATEMENT = [
  HEADER,
  "a1111111-1111-4111-8111-111111111111,Jul 20 2023 09:00:00,Completed,Purchase,-100.00,,0.00200000,,,50000.00,",
  `a2222222-2222-4222-8222-222222222222,Jul 22 2023 04:26:40,Completed,Send,,,-0.00100000,,,,${SEND_TXID}`,
].join("\n");

const waitForActivityRows = async (
  page: Page,
  count: number,
): Promise<void> => {
  await page.waitForFunction(
    (expected) =>
      document.querySelectorAll('[data-testid="activity-row"]').length >=
        expected &&
      document.querySelector('[data-testid="activity-loading"]') === null,
    count,
  );
};

const waitForHoldings = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    () => document.querySelector('[data-testid="portfolio-holdings"]') !== null,
  );
};

const openWalletPanel = async (page: Page) => {
  await page
    .getByTestId("source-row")
    .filter({ hasText: "Ledger" })
    .getByRole("button", { name: "Open details for Ledger" })
    .click();
  await expect(page.getByTestId("source-wallet-panel")).toBeVisible();
};

const closeWalletPanel = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("source-details-drawer")).toBeHidden();
};

const receivedMovement = (page: Page) =>
  page.getByTestId("activity-row").filter({ hasText: "+₿0.00020000" });

const pairedMovement = (page: Page) =>
  page.getByTestId("activity-row").filter({ hasText: "Strike → Ledger" });

const spentMovement = (page: Page) =>
  page
    .getByTestId("activity-row")
    .filter({ hasText: "-₿0.00100000" })
    .filter({ hasText: "Awaiting pairing" });

test.describe("a wallet imported after its past was spent", () => {
  test("lists the history's received and spent movements and values the paired sats from the original acquisition", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    await seedPreferences(page);

    await gotoSettled(page, "/sources?walletHistory=1");
    await importStatement(
      page,
      "strike-history.csv",
      HISTORY_STATEMENT,
      "Strike",
      2,
    );
    await addWallet(page);

    await gotoSettled(page, "/activity?walletHistory=1");
    await waitForActivityRows(page, 4);

    await expect(receivedMovement(page)).toHaveCount(1);
    await expect(receivedMovement(page)).toContainText("Ledger");
    await expect(pairedMovement(page)).toHaveCount(1);
    await expect(pairedMovement(page)).toContainText("-₿0.00100000");
    await expect(pairedMovement(page)).toContainText("Paired");

    await expect(spentMovement(page)).toHaveCount(1);
    await expect(spentMovement(page)).toContainText("Ledger");

    await gotoSettled(page, "/?walletHistory=1");
    await waitForHoldings(page);

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.00220000 BTC");
    await expect(holdings).toContainText("220,000 sats");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText(
      "€100.00",
    );
    await expect(page.getByTestId("portfolio-coverage")).toHaveText(
      "20,000 sats with no known basis",
    );
  });
});

test.describe("a wallet synced after a deeper scan", () => {
  test("C9 — a sync keeps the deeper walk's coverage and receives beyond the default limit", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    await seedPreferences(page);

    await gotoSettled(page, "/sources");
    await addWallet(page);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "20 addresses",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "2 outputs",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "135,000 sats",
    );
    await closeWalletPanel(page);

    await row.getByTestId("wallet-scan-extend").click();

    await expect(page.getByTestId("wallet-extension-answer")).toBeVisible({
      timeout: 15_000,
    });
    await expect(row.getByTestId("wallet-scan-extend")).toHaveCount(0, {
      timeout: 15_000,
    });

    await gotoSettled(page, "/sources?walletLateReceive=1");

    await row.getByTestId("wallet-scan-now").click();
    await expect(row.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    await openWalletPanel(page);
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "40 addresses",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "3 outputs",
    );
    await expect(page.getByTestId("wallet-chain-external-found")).toContainText(
      "160,000 sats",
    );
    await closeWalletPanel(page);
    await expect(row).toContainText("Active");

    await gotoSettled(page, "/activity?walletLateReceive=1");

    const lateMovement = page
      .getByTestId("activity-row")
      .filter({ hasText: "+₿0.00025000" });

    await expect(lateMovement).toHaveCount(1);
    await expect(lateMovement).toContainText("Ledger");
  });

  test("C7 — Home warns while the wallet's range is unproven and clears once a press proves it", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await skipDemoSeed(page);
    await seedPreferences(page, { lastBackupAt: Date.now() });

    await gotoSettled(page, "/sources");
    await addWallet(page);

    await gotoSettled(page, "/");

    const warning = page.getByRole("link", {
      name: "1 wallet walked short of its gap — search further in Sources",
    });

    await expect(warning).toBeVisible({ timeout: 15_000 });
    await expect(warning).toHaveAttribute("href", "/sources");

    await warning.click();
    await expect(page).toHaveURL(/\/sources$/);

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await row.getByTestId("wallet-scan-extend").click();
    await expect(page.getByTestId("wallet-extension-answer")).toBeVisible({
      timeout: 30_000,
    });

    await gotoSettled(page, "/");

    await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: "1 wallet walked short of its gap — search further in Sources",
      }),
    ).toHaveCount(0);
  });
});
