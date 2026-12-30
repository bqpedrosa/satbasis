import { expect, type Page, test } from "@playwright/test";
import {
  COINBASE_CSV_EXPORT,
  STRIKE_CSV_INFLOWS,
  STRIKE_CSV_STATEMENT,
} from "@satbasis/core/fixtures";
import {
  expandImportReports,
  expandUnrecognisedSummary,
  waitForStoredRows,
} from "./ledger-helpers";
import { gotoSettled, reloadSettled } from "./settle";
import {
  addStatement,
  chooseIntake,
  importStatementAccount,
  openAddFlow,
  openStatements,
} from "./sources-helpers";

const statementFiles = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `statement-${index + 1}.csv`,
    mimeType: "text/csv",
    buffer: Buffer.from(STRIKE_CSV_STATEMENT),
  }));

const popupScrollTop = async (page: Page): Promise<number> =>
  page.getByTestId("add-source-dialog").evaluate((dialog) => {
    dialog.scrollTop = 100;

    return dialog.scrollTop;
  });

const dialogMetrics = async (page: Page) =>
  page.getByTestId("add-source-dialog").evaluate((dialog) => {
    const body = dialog.querySelector("[data-slot='dialog-body']");

    return {
      clientHeight: dialog.clientHeight,
      scrollHeight: dialog.scrollHeight,
      clientWidth: dialog.clientWidth,
      scrollWidth: dialog.scrollWidth,
      bodyClientHeight: body?.clientHeight ?? 0,
      bodyScrollHeight: body?.scrollHeight ?? 0,
    };
  });

test.describe("sources screen", () => {
  test("adds a second statement to the account without adding a source", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");

    await expect(page.getByTestId("strike-account-select")).toContainText(
      "Strike",
    );
    await expect(page.getByTestId("source-label-input")).toHaveCount(0);

    await addStatement(
      page,
      "2026-09 Account Statement.csv",
      STRIKE_CSV_STATEMENT,
    );
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await reloadSettled(page);
    await expect(page.getByTestId("source-row")).toHaveCount(3);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "2026-inflows.csv", STRIKE_CSV_INFLOWS);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("3 imported");

    await gotoSettled(page, "/activity");

    for (const amount of ["+₿0.00012345", "+₿0.00000042", "+₿0.00067890"]) {
      const row = page.getByTestId("activity-row").filter({ hasText: amount });

      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Strike");
    }

    await gotoSettled(page, "/sources");
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });
  test("imports csv exports and reports the unrecognised rows", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);

    await expect(page.getByTestId("sources-csv-count")).toContainText(
      "1 file ready",
    );
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expandUnrecognisedSummary(page, "report-unrecognised");
    const counts = page.getByTestId("report-counts").first();

    await expect(page.getByTestId("report-counts")).toHaveCount(1);
    await expect(counts).toContainText("5 imported");
    await expect(counts).toContainText("0 updated");
    await expect(counts).toContainText("2 skipped");
    await expect(counts).toContainText("0 duplicate");

    const unrecognised = page.getByTestId("report-unrecognised-row");

    await expect(unrecognised).toHaveCount(5);
    await expect(unrecognised.first()).toContainText("Line 9");
    await expect(unrecognised.first()).toContainText(
      "unrecognised transaction type",
    );
    await unrecognised.first().getByTestId("report-row-raw-toggle").click();
    await expect(unrecognised.first()).toContainText(
      "77777777-7777-4777-8777-777777777777",
    );

    await page.getByTestId("strike-csv-done").click();

    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });
  test("imports inbound rows and pairs one with the statement's send", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([
      {
        name: "2026-09 Account Statement.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_STATEMENT),
      },
      {
        name: "2026-inflows.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(STRIKE_CSV_INFLOWS),
      },
    ]);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expandUnrecognisedSummary(page, "report-unrecognised");

    const counts = page.getByTestId("report-counts");

    await expect(counts).toHaveCount(2);
    await expect(counts.nth(0)).toContainText("5 imported");
    await expect(counts.nth(0)).toContainText("2 skipped");
    await expect(counts.nth(1)).toContainText("3 imported");
    await expect(counts.nth(1)).toContainText("0 skipped");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(5);

    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-table")).toBeVisible();

    for (const amount of ["+₿0.00012345", "+₿0.00000042", "+₿0.00067890"]) {
      const row = page.getByTestId("activity-row").filter({ hasText: amount });

      await expect(row).toHaveCount(1);
      await expect(row).toContainText("Transfer in");
      await expect(row).toContainText("Awaiting pairing");
      await expect(row).toContainText("Strike");
    }

    await page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.01487199" })
      .getByTestId("activity-row-open")
      .click();
    await page.getByTestId("activity-link-candidate").click();
    await page.getByRole("option").filter({ hasText: "+₿0.00067890" }).click();
    await page.getByTestId("activity-link-confirm").click();

    await expect(
      page.getByTestId("activity-row").filter({ hasText: "-₿0.01487199" }),
    ).toContainText("Paired");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "+₿0.00067890" }),
    ).toHaveCount(0);

    await reloadSettled(page);

    await expect(
      page.getByTestId("activity-row").filter({ hasText: "-₿0.01487199" }),
    ).toContainText("Paired");
    await expect(
      page.getByTestId("activity-row").filter({ hasText: "+₿0.00067890" }),
    ).toHaveCount(0);
  });
  test("keeps an imported strike statement across a reload", async ({
    page,
  }) => {
    const statement = {
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(STRIKE_CSV_STATEMENT),
    };

    await gotoSettled(page, "/sources");

    const strikeRow = page
      .getByTestId("source-row")
      .filter({ has: page.getByText("Strike", { exact: true }) });
    const syncedAt = strikeRow.locator("td").nth(3);
    const stampBefore = await syncedAt.textContent();

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([statement]);
    await page.getByTestId("strike-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await page.getByTestId("strike-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await expect
      .poll(async () => (await syncedAt.textContent()) !== stampBefore)
      .toBe(true);

    await reloadSettled(page);

    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page.getByTestId("sources-csv-input").setInputFiles([statement]);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expandImportReports(page);
    await expect(page.getByTestId("report-counts")).toContainText("0 imported");
    await expect(page.getByTestId("report-counts")).toContainText(
      "5 duplicates",
    );
    await expect(page.getByTestId("source-row")).toHaveCount(3);
  });
  test("C15 — opens a source's statements and the entries it holds after an import, and keeps both across a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "September statement");

    await openStatements(page, "September statement");

    await expect(
      page.getByRole("heading", { name: "September statement" }),
    ).toBeVisible();
    await expect(page.getByTestId("statements-record")).toHaveCount(1);
    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "statement.csv",
    );
    await expect(page.getByTestId("statements-record-format")).toHaveText(
      "Strike statement",
    );
    await expect(page.getByTestId("statements-record-period")).toContainText(
      "Sep 1, 2026",
    );
    await expect(page.getByTestId("statements-record-imported")).toContainText(
      "Landed",
    );
    await expect(page.getByTestId("statements-entries")).toHaveText("4");

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await reloadSettled(page);
    await openStatements(page, "September statement");

    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "statement.csv",
    );
    await expect(page.getByTestId("statements-entries")).toHaveText("4");
  });
  test("C16 — keeps the rows a statement could not read after the import dialog closes", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await importStatementAccount(page, "Unreadable rows");

    await openStatements(page, "Unreadable rows");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    const unreadableRows = page.getByTestId("statements-unrecognised-row");

    await expect(unreadableRows).toHaveCount(5);
    await expect(unreadableRows.first()).toContainText("Line 9");
    await expect(unreadableRows.first()).toContainText(
      "unrecognised transaction type",
    );
    await expect(unreadableRows.nth(2)).toContainText("unreadable amount");

    await page.keyboard.press("Escape");
    await reloadSettled(page);
    await openStatements(page, "Unreadable rows");
    await expandUnrecognisedSummary(page, "statements-unrecognised");

    await expect(page.getByTestId("statements-unrecognised-row")).toHaveCount(
      5,
    );
    await expect(
      page.getByTestId("statements-unrecognised-row").nth(2),
    ).toContainText("unreadable amount");
  });
  test("shows Statements alone for a Coinbase source with no API-key tab", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Coinbase statements");
    await page.getByTestId("source-label-input").fill("Coinbase drawer");
    await addStatement(page, "coinbase-transactions.csv", COINBASE_CSV_EXPORT);
    await page.getByTestId("coinbase-csv-submit").click();
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await page.getByTestId("coinbase-csv-done").click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();

    await openStatements(page, "Coinbase drawer");

    const drawer = page.getByTestId("source-details-drawer");
    await expect(drawer.getByTestId("source-details-statements")).toBeVisible();
    await expect(drawer.getByTestId("source-details-tab-api-key")).toHaveCount(
      0,
    );
    await expect(
      drawer.getByTestId("source-details-tab-statements"),
    ).toHaveCount(0);
    await expect(drawer.getByRole("tablist")).toHaveCount(0);
    await expect(drawer).not.toContainText(
      "The Coinbase API key feed is not available yet.",
    );
  });
  test("adds a statement from inside the drawer and still lists it after a reload", async ({
    page,
  }) => {
    await gotoSettled(page, "/sources");
    await openStatements(page, "Strike");

    const drawer = page.getByTestId("source-details-drawer");

    await expect(drawer.getByTestId("strike-account-select")).toHaveCount(0);
    await expect(drawer.getByTestId("source-label-input")).toHaveCount(0);
    await addStatement(page, "drawer-statement.csv", STRIKE_CSV_STATEMENT);
    await drawer.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "drawer-statement.csv",
    );

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("source-details-drawer")).toBeHidden();

    await reloadSettled(page);
    await openStatements(page, "Strike");

    await expect(page.getByTestId("statements-record-file")).toHaveText(
      "drawer-statement.csv",
    );
  });
  test("keeps the import action in view with eight statements chosen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page
      .getByTestId("sources-csv-input")
      .setInputFiles(statementFiles(8));

    await expect(page.getByTestId("sources-csv-count")).toContainText(
      "8 files ready",
    );

    const chosen = await dialogMetrics(page);

    expect(await popupScrollTop(page)).toBe(0);
    await expect(page.getByTestId("strike-csv-submit")).toBeInViewport({
      ratio: 1,
    });

    const chosenFiles = await page
      .getByTestId("sources-csv-files")
      .evaluate((list) => ({
        clientHeight: list.clientHeight,
        scrollHeight: list.scrollHeight,
      }));

    expect(chosenFiles.clientHeight).toBeLessThanOrEqual(160);
    expect(chosenFiles.scrollHeight).toBeGreaterThan(chosenFiles.clientHeight);
    expect(chosen.scrollHeight - chosen.clientHeight).toBeLessThanOrEqual(0);

    await page.getByTestId("strike-csv-submit").click();
    await waitForStoredRows(page, { store: "statements", count: 8 });
    await expect(page.getByTestId("sources-import-report")).toBeVisible();
    await expect(page.getByTestId("strike-csv-done")).toBeInViewport({
      ratio: 1,
    });

    const report = await dialogMetrics(page);

    expect(report.bodyScrollHeight).toBeGreaterThan(report.bodyClientHeight);
    expect(report.scrollWidth - report.clientWidth).toBeLessThanOrEqual(0);
    expect(await popupScrollTop(page)).toBe(0);
  });
  test("keeps the close button clickable after the body scrolls to its end", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await page
      .getByTestId("sources-csv-input")
      .setInputFiles(statementFiles(8));
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();

    const body = page.locator("[data-slot='dialog-body']");
    const scrolled = await body.evaluate((element) => {
      element.scrollTop = element.scrollHeight;

      return {
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
        scrollTop: element.scrollTop,
      };
    });

    expect(scrolled.scrollHeight).toBeGreaterThan(scrolled.clientHeight);
    expect(scrolled.scrollTop).toBeGreaterThan(0);

    await expect(page.locator("[data-slot='dialog-title']")).toBeInViewport({
      ratio: 1,
    });
    await expect(
      page.locator("[data-slot='dialog-description']"),
    ).toBeInViewport({ ratio: 1 });

    const close = page.getByRole("button", { name: "Close" });

    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(page.getByTestId("add-source-dialog")).toBeHidden();
  });
  test("expands a file's rows and reveals a raw row from the keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoSettled(page, "/sources");
    await openAddFlow(page);
    await chooseIntake(page, "Strike statements");
    await addStatement(page, "statement.csv", STRIKE_CSV_STATEMENT);
    await page.getByTestId("strike-csv-submit").click();

    await expect(page.getByTestId("sources-import-report")).toBeVisible();

    const toggle = page.getByTestId("report-file-toggle").first();

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("report-summary-unreadable")).toContainText(
      "5 rows couldn't be read",
    );
    await expect(page.getByTestId("report-counts")).toHaveCount(0);

    await toggle.click();

    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("report-counts")).toContainText("5 imported");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(0);

    const summary = page.getByTestId("report-unrecognised").first();

    await expect(summary).toHaveAttribute("aria-expanded", "false");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(summary).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("report-unrecognised-row")).toHaveCount(5);

    const rawToggle = page.getByTestId("report-row-raw-toggle").first();

    await rawToggle.focus();
    await page.keyboard.press("Enter");

    await expect(rawToggle).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByTestId("report-unrecognised-row").first(),
    ).toContainText("77777777-7777-4777-8777-777777777777");

    await expect(page.getByTestId("strike-csv-done")).toBeInViewport({
      ratio: 1,
    });

    const overflow = await page
      .getByTestId("add-source-dialog")
      .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);

    expect(overflow).toBeLessThanOrEqual(0);
  });
});
