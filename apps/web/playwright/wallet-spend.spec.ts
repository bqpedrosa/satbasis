import { expect, type Page, test } from "@playwright/test";
import { addWallet, skipDemoSeed } from "./ledger-helpers";
import { gotoSettled } from "./settle";

const classifySpentReceipt = async (page: Page) => {
  await page
    .getByTestId("activity-row")
    .filter({ hasText: "+₿0.00120000" })
    .getByTestId("activity-row-open")
    .click();
  await page.getByTestId("activity-classify-reason").click();
  await page.getByRole("option", { name: "Mining reward" }).click();
  await page.getByTestId("activity-classify-basis").fill("45.00");
  await page.getByTestId("activity-classify-confirm").click();
  await expect(page.getByTestId("activity-classify-confirm")).toHaveCount(0, {
    timeout: 15_000,
  });
};

test.describe("wallet spend", () => {
  test("records a spend as a movement paired with its destination receipt and values it from the original acquisition", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    await gotoSettled(page, "/sources?walletSpend=1");
    await addWallet(page);

    await gotoSettled(page, "/activity?walletSpend=1");
    await classifySpentReceipt(page);

    await gotoSettled(page, "/sources?walletSpend=2");

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await row.getByTestId("wallet-scan-now").click();
    await expect(row.getByTestId("wallet-scan-now")).toBeDisabled();
    await expect(row.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    await gotoSettled(page, "/activity?walletSpend=2");

    const movement = page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00120000" });

    await expect(movement).toHaveCount(1);
    await expect(movement).toContainText("Transfer out");
    await expect(movement).toContainText("Paired");

    await gotoSettled(page, "/?walletSpend=2");

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.00119000 BTC");
    await expect(holdings).toContainText("119,000 sats");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText("$44.62");
    await expect(page.getByTestId("portfolio-coverage")).toHaveCount(0);
  });
});
