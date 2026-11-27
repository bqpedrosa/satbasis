import { expect, test } from "@playwright/test";
import { addWallet, skipDemoSeed } from "./ledger-helpers";
import { gotoSettled } from "./settle";

test.describe("wallet floor", () => {
  test("records a floored spend as one paired outflow whose figure is the rows it spent", async ({
    page,
  }) => {
    await skipDemoSeed(page);
    await gotoSettled(page, "/sources?walletFloor=1");
    await addWallet(page);

    await gotoSettled(page, "/activity?walletFloor=1");

    const movement = page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00120000" });

    await expect(movement).toHaveCount(1);
    await expect(movement).toContainText("Transfer out");
    await expect(movement).toContainText("Paired");

    await movement.getByTestId("activity-row-open").click();

    await expect(page.getByTestId("activity-detail-residue")).toContainText(
      "This figure is the 120,000 sats of rows this wallet spent. The wallet's own outputs of the same transaction sum to 121,000, more than those rows, and the transaction's fee is 1,000 sats.",
    );
  });
});
