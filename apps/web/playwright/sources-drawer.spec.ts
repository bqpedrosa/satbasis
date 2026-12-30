import { expect, test } from "@playwright/test";
import {
  DEMO_SECOND_ACCOUNT_DESCRIPTOR,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import { countAddressRowsForWallet } from "./chain-state-helpers";
import {
  addWallet,
  expandImportReports,
  expandUnrecognisedSummary,
} from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";
import {
  chooseIntake,
  importStatementAccount,
  openAddFlow,
  openStatements,
} from "./sources-helpers";
import {
  addStrikeKey,
  findSourceId,
  readStoredKey,
} from "./strike-key-helpers";

test.describe("sources screen", () => {
  test("source details drawer spans the mobile viewport and caps at 42rem on desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");

    await expect
      .poll(async () => (await drawer.boundingBox())?.width)
      .toBe(375);
    await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(0);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 720 });
    await openStatements(page, "Strike");

    await expect
      .poll(async () => (await drawer.boundingBox())?.width)
      .toBe(672);
    await expect.poll(async () => (await drawer.boundingBox())?.x).toBe(608);
  });
  test("drawer tabs show a pointer cursor on hover", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    for (const testId of [
      "source-details-tab-statements",
      "source-details-tab-api-key",
    ]) {
      const tab = page.getByTestId(testId);
      await tab.hover();
      await expect
        .poll(async () =>
          tab.evaluate((element) => getComputedStyle(element).cursor),
        )
        .toBe("pointer");
    }
  });
  test("entries block clears the add form footer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");
    const entries = page.getByTestId("statements-entries");
    await expect(entries).toBeVisible();

    const footerBox = await drawer
      .locator('[data-slot="dialog-footer"]')
      .boundingBox();
    const entriesBox = await entries.boundingBox();
    expect(footerBox).not.toBeNull();
    expect(entriesBox).not.toBeNull();
    if (footerBox === null || entriesBox === null) {
      throw new Error("drawer footer or entries count has no box");
    }
    expect(entriesBox.y).toBeGreaterThan(footerBox.y + footerBox.height);
    expect(
      entriesBox.y - (footerBox.y + footerBox.height),
    ).toBeGreaterThanOrEqual(32);
  });
  test("shows a key added via Add source in the drawer API Key tab and removes it to the no-key state", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Drawer key",
      apiKey,
      optIn: true,
      newAccount: true,
    });

    await openStatements(page, "Drawer key");
    await page.getByRole("tab", { name: "API Key" }).click();

    await expect(page.getByTestId("source-api-key-state")).toHaveText(
      "A key is kept on this device for this account.",
    );
    await expect(page.getByTestId("source-api-key-add")).toBeDisabled();
    await expect(page.getByTestId("source-api-key-masked")).toBeVisible();
    await expect(page.getByTestId("source-api-key-masked")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Delete API Key" }),
    ).toBeVisible();
    expect(await readStoredKey(page, sourceId)).toBe(apiKey);

    await page.getByRole("button", { name: "Delete API Key" }).click();
    await expect(
      page.getByTestId("source-api-key-remove-dialog"),
    ).toBeVisible();
    await page.getByTestId("source-api-key-remove-confirm").click();

    await expect(page.getByTestId("source-api-key-state")).toHaveText(
      "No key is kept for this account.",
    );
    await expect(page.getByTestId("source-api-key-add")).toBeEnabled();
    expect(await readStoredKey(page, sourceId)).toBeNull();
  });
  test("source details drawer scrolls a tall record to its last skipped row", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    const [header] = STRIKE_CSV_STATEMENT.split("\n");
    const tallStatement = [
      header,
      "11111111-1111-4111-8111-111111111111,Sep 01 2026 09:15:20,Completed,Purchase,-42.50,,0.00063331,,,67107.74,",
      ...Array.from({ length: 40 }, (_, index) =>
        [
          `77777777-7777-4777-8777-${String(index).padStart(12, "0")}`,
          "Sep 17 2026 09:15:20",
          "Completed",
          "Transfer",
          "-65.00",
          "",
          "0.00097336",
          "",
          "",
          "66778.99",
          "",
        ].join(","),
      ),
    ].join("\n");

    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "Tall statement", tallStatement);

    await openStatements(page, "Tall statement");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    const skippedRows = page.getByTestId("statements-unrecognised-row");
    await expect(skippedRows).toHaveCount(40);
    await expect(page.getByTestId("statements-entries")).toBeVisible();
    await expect(page.locator('[data-slot="sheet-title"]')).toBeVisible();
    await expect(
      page.getByText(
        "Each file that landed on this device, and the entries the account holds today.",
      ),
    ).toBeVisible();

    const drawerBody = page.getByTestId("source-details-drawer-body");
    const lastSkippedRow = skippedRows.last();
    const beforeOverflow = await drawerBody.evaluate((element) => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    expect(beforeOverflow.scrollHeight).toBeGreaterThan(
      beforeOverflow.clientHeight,
    );

    const drawer = page.getByTestId("source-details-drawer");
    const drawerBox = await drawer.boundingBox();
    const entriesBox = await page
      .getByTestId("statements-entries")
      .boundingBox();
    expect(drawerBox).not.toBeNull();
    expect(entriesBox).not.toBeNull();
    if (drawerBox === null || entriesBox === null) {
      throw new Error("drawer or entries count has no box");
    }
    expect(drawerBox.height).toBeLessThanOrEqual(600);
    expect(entriesBox.y).toBeGreaterThanOrEqual(drawerBox.y);
    expect(entriesBox.y + entriesBox.height).toBeLessThanOrEqual(
      drawerBox.y + drawerBox.height,
    );

    const statementsReceivedBox = await page
      .getByText("Statements received", { exact: true })
      .boundingBox();
    expect(statementsReceivedBox).not.toBeNull();
    if (statementsReceivedBox === null) {
      throw new Error("Statements received label has no box");
    }
    expect(
      statementsReceivedBox.y - (entriesBox.y + entriesBox.height),
    ).toBeGreaterThanOrEqual(20);

    const bodyBefore = await drawerBody.boundingBox();
    const lastBefore = await lastSkippedRow.boundingBox();
    expect(bodyBefore).not.toBeNull();
    expect(lastBefore).not.toBeNull();
    if (bodyBefore === null || lastBefore === null) {
      throw new Error("drawer body or last skipped row has no box");
    }
    expect(lastBefore.y + lastBefore.height).toBeGreaterThan(
      bodyBefore.y + bodyBefore.height,
    );

    await drawerBody.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });

    const bodyAfter = await drawerBody.boundingBox();
    const lastAfter = await lastSkippedRow.boundingBox();
    expect(bodyAfter).not.toBeNull();
    expect(lastAfter).not.toBeNull();
    if (bodyAfter === null || lastAfter === null) {
      throw new Error("drawer body or last skipped row has no box");
    }
    expect(lastAfter.y).toBeGreaterThanOrEqual(bodyAfter.y);
    expect(lastAfter.y + lastAfter.height).toBeLessThanOrEqual(
      bodyAfter.y + bodyAfter.height + 1,
    );

    await expect(page.locator('[data-slot="sheet-title"]')).toBeVisible();
  });
  test("adds a key to the account that already holds statements", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_STATEMENT),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openAddFlow(page);
    await chooseIntake(page, "Strike API key");
    await expect(page.getByTestId("strike-account-select")).toContainText(
      "Strike",
    );
    await page.getByTestId("strike-key-input").fill(apiKey);
    await page.getByTestId("strike-key-opt-in").click();
    await page.getByTestId("strike-key-submit").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    const sourceId = await findSourceId(page, "Strike");

    expect(sourceId).not.toBeNull();
    await expect.poll(() => readStoredKey(page, sourceId ?? "")).toBe(apiKey);
  });
  test("refuses to remove the account that owns ledger entries", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await page
      .getByRole("button", { name: "Remove Strike", exact: true })
      .click();

    await expect(page.getByTestId("remove-source-dialog")).toContainText(
      "The ledger keeps them, with your notes and pairings.",
    );
    await expect(page.getByTestId("remove-source-dialog")).toContainText(
      "still holds 27 ledger entries",
    );
    await expect(page.getByTestId("remove-source-confirm")).toHaveCount(0);

    await page.getByRole("button", { name: "Keep source" }).click();
    await reloadSettled(page);

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Strike", { exact: true })).toHaveCount(1);
  });
  test("removes a source that owns no entries, with its stored key", async ({
    page,
  }) => {
    const apiKey = "fake-strike-key-for-tests";

    await gotoSettled(page, "/sources");
    const sourceId = await addStrikeKey(page, {
      label: "Strike removable",
      apiKey,
      optIn: true,
      newAccount: true,
    });

    expect(await readStoredKey(page, sourceId)).toBe(apiKey);
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    await page
      .getByRole("button", { name: "Remove Strike removable", exact: true })
      .click();

    await expect(page.getByTestId("remove-source-revoke")).toBeVisible();
    await expect(page.getByTestId("remove-source-confirm")).toBeVisible();

    await page.getByTestId("remove-source-confirm").click();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Strike removable")).toHaveCount(0);
    await expect.poll(() => readStoredKey(page, sourceId)).toBeNull();

    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByTestId("settings-preferences")).toBeVisible();
    await expect(page.getByTestId("settings-strike-key")).toHaveCount(0);
  });
  test("removes a scanned wallet's chain state and scans it again on a re-add", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await addWallet(page, {
      label: "Ledger unused",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
    });
    await expect(page.getByTestId("source-row")).toHaveCount(4);

    const sourceId = await findSourceId(page, "Ledger unused");

    if (sourceId === null) {
      throw new Error("the scanned wallet was not persisted");
    }

    expect(await countAddressRowsForWallet(page, sourceId)).toBeGreaterThan(0);

    await page
      .getByRole("button", { name: "Remove Ledger unused", exact: true })
      .click();
    await expect(page.getByTestId("remove-source-confirm")).toBeVisible();
    await page.getByTestId("remove-source-confirm").click();

    await expect(page.getByTestId("source-row")).toHaveCount(3);
    await expect(page.getByText("Ledger unused", { exact: true })).toHaveCount(
      0,
    );
    await expect.poll(() => countAddressRowsForWallet(page, sourceId)).toBe(0);

    await addWallet(page, {
      label: "Ledger unused",
      descriptor: DEMO_SECOND_ACCOUNT_DESCRIPTOR,
    });

    const readdedId = await findSourceId(page, "Ledger unused");

    if (readdedId === null) {
      throw new Error("the re-added wallet was not persisted");
    }

    expect(readdedId).not.toBe(sourceId);
    await expect
      .poll(() => countAddressRowsForWallet(page, readdedId))
      .toBeGreaterThan(0);
  });
  test("persists a removal across a reload", async ({ page }) => {
    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await page
      .getByRole("button", { name: "Remove Passport", exact: true })
      .click();
    await page.getByTestId("remove-source-confirm").click();
    await expect(page.getByTestId("source-row")).toHaveCount(2);

    await reloadSettled(page);

    await expect(page.getByTestId("source-row")).toHaveCount(2);
    await expect(page.getByText("Passport", { exact: true })).toHaveCount(0);
  });
});
