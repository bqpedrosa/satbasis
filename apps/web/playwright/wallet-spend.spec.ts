import { expect, type Page, test } from "@playwright/test";
import { DEMO_WALLET_DESCRIPTOR } from "@zk-sats/core/fixtures";

const skipDemoSeed = async (page: Page) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("zk-sats.demo-seeded", "1");
  });
};

const addWallet = async (page: Page) => {
  await page.getByTestId("sources-add").click();
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Wallet descriptor" }).click();
  await page.getByTestId("source-label-input").fill("Ledger");
  await page
    .getByTestId("wallet-descriptor-input")
    .fill(DEMO_WALLET_DESCRIPTOR);
  await page.getByTestId("wallet-descriptor-submit").click();
  await expect(page.getByTestId("wallet-scan-done")).toBeVisible();
  await page.getByTestId("wallet-scan-done-button").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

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
    await page.goto("/sources");
    await addWallet(page);

    await page.goto("/activity");
    await classifySpentReceipt(page);

    await page.goto("/sources?walletSpend=1");

    const row = page.getByTestId("source-row").filter({ hasText: "Ledger" });

    await row.getByTestId("wallet-scan-now").click();
    await expect(row.getByTestId("wallet-scan-now")).toBeDisabled();
    await expect(row.getByTestId("wallet-scan-now")).toBeEnabled({
      timeout: 15_000,
    });

    await page.goto("/activity?walletSpend=1");

    const movement = page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00120000" });

    await expect(movement).toHaveCount(1);
    await expect(movement).toContainText("Transfer out");
    await expect(movement).toContainText("Paired");

    await page.goto("/?walletSpend=1");

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.00119000 BTC");
    await expect(holdings).toContainText("119,000 sats");
    await expect(page.getByTestId("portfolio-cost-basis")).toHaveText("$44.62");
    await expect(page.getByTestId("portfolio-coverage")).toHaveCount(0);
  });
});
