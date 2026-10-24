import { expect, type Page, test } from "@playwright/test";
import { COINBASE_CSV_EXPORT } from "@zk-sats/core/fixtures";

const skipDemoSeed = async (page: Page) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("zk-sats.demo-seeded", "1");
  });
};

const seedPreferences = async (page: Page) => {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "zk-sats.preferences",
      JSON.stringify({ currency: "EUR", lastBackupAt: null }),
    );
  });
};

const importCoinbaseExport = async (page: Page) => {
  await page.goto("/sources");
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();

  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Coinbase statements" }).click();

  await page.getByTestId("source-label-input").fill("Coinbase");
  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name: "coinbase-transactions.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(COINBASE_CSV_EXPORT),
    },
  ]);
  await page.getByTestId("coinbase-csv-submit").click();

  await expect(page.getByTestId("report-counts")).toContainText("5 imported");
  await expect(page.getByTestId("report-unrecognised")).toHaveCount(0);

  await page.getByTestId("coinbase-csv-done").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

const openRow = async (page: Page, amount: string) => {
  await page
    .getByTestId("activity-row")
    .filter({ hasText: amount })
    .getByTestId("activity-row-open")
    .click();
};

const closeDetail = async (page: Page) => {
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByTestId("activity-link-candidate")).toBeHidden();
};

test.describe("coinbase export", () => {
  test("imports the export and renders a wholly recorded stack", async ({
    page,
  }) => {
    const pageErrors: string[] = [];

    page.on("pageerror", (error) => pageErrors.push(error.message));

    await skipDemoSeed(page);
    await seedPreferences(page);

    await importCoinbaseExport(page);

    await page.goto("/");

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.01400000 BTC");
    await expect(holdings).toContainText("1,400,000 sats");
    await expect(page.getByTestId("portfolio-card")).toHaveCount(1);
    await expect(page.getByTestId("portfolio-cost-basis")).toContainText(
      "1,260.00",
    );

    const coverage = page.getByTestId("portfolio-coverage");

    await expect(coverage).toHaveCount(0);
    await expect(page.getByText(/Estimated basis:/)).toHaveCount(0);
    await expect(page.getByText(/with no known basis/)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test("offers the Receive as a pairing candidate and no classify action", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    await seedPreferences(page);

    await importCoinbaseExport(page);
    await page.goto("/activity");

    const receive = page
      .getByTestId("activity-row")
      .filter({ hasText: "+₿0.00100000" });

    await expect(receive).toHaveCount(1);
    await expect(receive).toContainText("Transfer in");
    await expect(receive).toContainText("Unpaired");
    await expect(receive).toContainText("Coinbase");

    await openRow(page, "+₿0.00100000");

    await expect(page.getByTestId("activity-link-candidate")).toBeVisible();
    await expect(page.getByTestId("activity-classify-reason")).toHaveCount(0);

    await closeDetail(page);

    await openRow(page, "-₿0.00050000");

    await page.getByTestId("activity-link-candidate").click();
    await expect(
      page.getByRole("option").filter({ hasText: "+₿0.00100000" }),
    ).toHaveCount(1);
  });
});
