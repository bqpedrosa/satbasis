import { expect, test } from "@playwright/test";
import { DEMO_WALLET_DESCRIPTOR } from "@zk-sats/core/fixtures";

test.describe("activity screen", () => {
  test("filters the ledger by type", async ({ page }) => {
    await page.goto("/activity");

    await expect(page.getByTestId("activity-table")).toBeVisible();
    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await page.getByTestId("activity-type-filter").click();
    await page.getByRole("option", { name: "Disposal" }).click();

    await expect(page).toHaveURL(/\?type=disposal$/);
    await expect(page.getByTestId("activity-row")).toHaveCount(1);
  });

  test("pages forward and back through cursors", async ({ page }) => {
    await page.goto("/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);
    await expect(page.getByTestId("activity-page")).toHaveText("Page 1");
    await expect(page.getByTestId("activity-previous-page")).toBeDisabled();
    await expect(page.getByTestId("activity-next-page")).toBeEnabled();

    const firstPage = await page.getByTestId("activity-row").allTextContents();

    await page.getByTestId("activity-next-page").click();

    await expect(page.getByTestId("activity-page")).toHaveText("Page 2");
    await expect(page.getByTestId("activity-row")).toHaveCount(10);
    await expect(page.getByTestId("activity-next-page")).toBeDisabled();

    await page.getByTestId("activity-previous-page").click();

    await expect(page.getByTestId("activity-page")).toHaveText("Page 1");
    await expect(page.getByTestId("activity-row")).toHaveCount(19);
    expect(await page.getByTestId("activity-row").allTextContents()).toEqual(
      firstPage,
    );
  });

  test("keeps rendering the local feed when the browser goes offline", async ({
    page,
    context,
  }) => {
    await page.goto("/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await context.setOffline(true);

    await expect(page.getByTestId("activity-row")).toHaveCount(19);

    await context.setOffline(false);
  });

  test("sorts by date ascending", async ({ page }) => {
    await page.goto("/activity");

    await expect(page.getByTestId("activity-row").first()).toContainText(
      "Sep 29",
    );

    await page.getByTestId("activity-sort-date").click();

    await expect(page).toHaveURL(/\?order=asc$/);
    await expect(page.getByTestId("activity-row").first()).toContainText(
      "Sep 6",
    );
  });

  test("opens a row in the detail drawer", async ({ page }) => {
    await page.goto("/activity");

    await page.getByTestId("activity-row-open").first().click();

    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText("Date & time")).toBeVisible();
    await expect(page.getByText("Not provided").first()).toBeVisible();
  });

  test("links an unpaired transfer and folds the pair into one movement", async ({
    page,
  }) => {
    await page.goto("/activity");

    await expect(page.getByTestId("activity-row")).toHaveCount(19);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(2);

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Unpaired" })
      .first()
      .getByTestId("activity-row-open")
      .click();

    await page.getByTestId("activity-link-candidate").click();
    await page.getByRole("option").first().click();
    await page.getByTestId("activity-link-confirm").click();

    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Paired", { exact: true })).toHaveCount(2);
    await expect(page.getByTestId("activity-row")).toHaveCount(18);

    await page.reload();

    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Paired", { exact: true })).toHaveCount(2);
    await expect(page.getByTestId("activity-row")).toHaveCount(18);
  });

  test("unlinks a paired transfer and the unpaired badge survives a reload", async ({
    page,
  }) => {
    await page.goto("/activity");

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(1);

    await page
      .getByTestId("activity-row")
      .filter({ has: page.getByText("Paired", { exact: true }) })
      .getByTestId("activity-row-open")
      .click();
    await page.getByTestId("activity-unlink").click();

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(4);

    await page.reload();

    await expect(page.getByText("Paired", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Unpaired", { exact: true })).toHaveCount(4);
  });

  test("shows a scanned wallet's outputs in the feed", async ({ page }) => {
    await page.goto("/sources");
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

    await page.goto("/activity?order=asc");

    const rows = page.getByTestId("activity-row").filter({ hasText: "Ledger" });

    await expect(rows).toHaveCount(5);
    const receipts = rows.filter({ hasText: "Unclassified receipt" });

    await expect(receipts).toHaveCount(3);
    await expect(receipts.filter({ hasText: "Awaiting pairing" })).toHaveCount(
      0,
    );
    await expect(receipts.filter({ hasText: "Paired" })).toHaveCount(0);
    await expect(receipts.filter({ hasText: "Unpaired" })).toHaveCount(0);
    await expect(rows.filter({ hasText: "Transfer out" })).toHaveCount(2);
    await expect(rows.filter({ hasText: "+₿0.00120000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "+₿0.00100000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "+₿0.00020000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "-₿0.00100000" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "-₿0.00020000" })).toHaveCount(1);
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "0.00015000" }),
    ).toHaveCount(0);
  });

  test("classifies an unclassified receipt and persists it across a reload", async ({
    page,
  }) => {
    await page.goto("/activity");

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Received on-chain" })
      .getByTestId("activity-row-open")
      .click();

    await page.getByTestId("activity-classify-reason").click();
    await page.getByRole("option", { name: "Mining reward" }).click();
    await page.getByTestId("activity-classify-basis").fill("123.45");
    await page.getByTestId("activity-classify-confirm").click();
    await expect(page.getByTestId("activity-classify-confirm")).toHaveCount(0, {
      timeout: 15_000,
    });

    await page.reload();

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "Received on-chain" })
      .getByTestId("activity-row-open")
      .click();

    await expect(page.getByRole("dialog")).toContainText("Mining reward");
    await expect(page.getByRole("dialog")).toContainText("123.45");
  });
});
