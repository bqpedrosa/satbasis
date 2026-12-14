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
  "c1111111-1111-4111-8111-111111111111,Jun 01 2023 09:00:00,Completed,Purchase,-100.00,,0.00200000,,,50000.00,",
  `c2222222-2222-4222-8222-222222222222,Jun 02 2023 12:00:00,Completed,Send,,,-0.00150000,,,,${SEND_TXID}`,
  "c3333333-3333-4333-8333-333333333333,Jun 05 2023 09:00:00,Completed,Purchase,-100.00,,0.00200000,,,50000.00,",
].join("\n");

const SAVINGS_STATEMENT = [
  HEADER,
  "c4444444-4444-4444-8444-444444444444,Jun 20 2023 12:00:00,Completed,Receive,,,0.00090000,,,,",
].join("\n");

const sendRow = (page: Page) =>
  page
    .getByTestId("activity-row")
    .filter({ hasText: "Strike" })
    .filter({ hasText: "-₿0.00150000" });

test.describe("a transfer whose window every other source accounts for", () => {
  test("marks a pending transfer unpaired after a deeper scan proves both gaps", async ({
    page,
  }) => {
    test.setTimeout(60_000);

    await skipDemoSeed(page);
    await seedPreferences(page);

    await gotoSettled(page, "/sources");
    await importStatement(page, "strike.csv", HISTORY_STATEMENT, "Strike", 3);
    await importStatement(
      page,
      "savings.csv",
      SAVINGS_STATEMENT,
      "Strike savings",
      1,
      { asNewAccount: true },
    );
    await addWallet(page);

    await gotoSettled(page, "/activity");

    await expect(sendRow(page)).toContainText("Awaiting pairing");

    await gotoSettled(page, "/sources");

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await row.getByTestId("wallet-scan-extend").click();
    await expect(page.getByTestId("wallet-extension-answer")).toBeVisible({
      timeout: 30_000,
    });

    await gotoSettled(page, "/activity");

    await expect(sendRow(page)).toContainText("Unpaired");

    await sendRow(page).getByTestId("activity-row-open").click();
    await page.getByTestId("activity-link-candidate").click();

    await expect(page.getByRole("option")).toHaveText([
      "Jun 20 · Strike savings · +₿0.00090000",
    ]);
  });
});
