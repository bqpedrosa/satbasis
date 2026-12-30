import { expect, type Page } from "@playwright/test";
import { STRIKE_CSV_STATEMENT } from "@satbasis/core/fixtures";
import { expandImportReports } from "./ledger-helpers";

export const openAddFlow = async (page: Page) => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();
};

export const chooseIntake = async (page: Page, name: string) => {
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name }).click();
};

export const addStatement = async (page: Page, name: string, text: string) => {
  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name,
      mimeType: "text/csv",
      buffer: Buffer.from(text),
    },
  ]);
};

export const chooseNewAccount = async (page: Page) => {
  await page.getByTestId("strike-account-select").click();
  await page.getByRole("option", { name: "New account" }).click();
};

export const importStatementAccount = async (
  page: Page,
  label: string,
  text: string = STRIKE_CSV_STATEMENT,
) => {
  await openAddFlow(page);
  await chooseIntake(page, "Strike statements");
  await chooseNewAccount(page);
  await page.getByTestId("source-label-input").fill(label);
  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(text),
    },
  ]);
  await page.getByTestId("strike-csv-submit").click();
  await expect(page.getByTestId("sources-import-report")).toBeVisible();
  await expandImportReports(page);
  await page.getByTestId("strike-csv-done").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

export const openStatements = async (page: Page, label: string) => {
  const row = page
    .getByTestId("source-row")
    .filter({ has: page.getByText(label, { exact: true }) });

  await row.getByRole("button", { name: `Open details for ${label}` }).click();
  await expect(page.getByTestId("source-details-drawer")).toBeVisible();
};
