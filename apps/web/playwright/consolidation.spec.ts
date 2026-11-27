import { expect, test } from "@playwright/test";
import {
  CONSOLIDATION_STATEMENT_ONE,
  CONSOLIDATION_STATEMENT_TWO,
} from "@zk-sats/core/fixtures";
import {
  addWallet,
  importStatement,
  seedPreferences,
  skipDemoSeed,
} from "./ledger-helpers";
import { gotoSettled } from "./settle";

test.describe("a consolidation grouped by hand", () => {
  test.describe.configure({ timeout: 120_000 });

  test("keeps the movement's basis and reports a wholly recorded stack", async ({
    page,
  }) => {
    const pageErrors: string[] = [];

    page.on("pageerror", (error) => pageErrors.push(error.message));

    await skipDemoSeed(page);
    await seedPreferences(page);

    await gotoSettled(page, "/sources?consolidation=1");
    await importStatement(
      page,
      "strike-september-2026.csv",
      CONSOLIDATION_STATEMENT_ONE,
      "Strike",
      6,
    );
    await importStatement(
      page,
      "strike-october-2026.csv",
      CONSOLIDATION_STATEMENT_TWO,
      "Strike",
      3,
    );
    await addWallet(page);

    await gotoSettled(page, "/activity?consolidation=1");

    const outflow = page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00100000" })
      .first();

    await expect(outflow).toHaveCount(1);
    await expect(outflow).toContainText("Awaiting pairing");

    await outflow.getByTestId("activity-row-open").click();

    await expect(page.getByTestId("activity-group-confirm")).toBeVisible();

    const candidates = page.getByTestId("activity-group-candidate");

    for (let index = 0; index < (await candidates.count()); index += 1) {
      await candidates.nth(index).click();
    }

    await expect(page.getByTestId("activity-group-sums")).toContainText(
      "600,000",
    );
    await expect(page.getByTestId("activity-group-excess")).toHaveCount(0);

    await page.getByTestId("activity-group-confirm").click();
    await expect(page.getByTestId("activity-ungroup")).toBeVisible();

    await page.getByRole("button", { name: "Close" }).click();

    const groupedRow = page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00100000" })
      .first();

    await expect(groupedRow).toContainText("Grouped");
    await expect(groupedRow).toContainText("Paired");
    await expect(groupedRow).not.toContainText("Unpaired");

    await gotoSettled(page, "/?consolidation=1");

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.00600000 BTC");
    await expect(holdings).toContainText("600,000 sats");
    await expect(page.getByTestId("portfolio-cost-basis")).toContainText(
      "300.00",
    );
    await expect(page.getByTestId("portfolio-coverage")).toHaveCount(0);
    await expect(page.getByText(/Estimated basis:/)).toHaveCount(0);
    await expect(page.getByText(/with no known basis/)).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });
});
