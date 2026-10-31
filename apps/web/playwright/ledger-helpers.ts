import { expect, type Page } from "@playwright/test";
import { DEMO_WALLET_DESCRIPTOR } from "@zk-sats/core/fixtures";

export const skipDemoSeed = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    window.localStorage.setItem("zk-sats.demo-seeded", "1");
  });
};

export const seedPreferences = async (
  page: Page,
  {
    currency = "EUR",
    lastBackupAt = null,
  }: {
    currency?: string;
    lastBackupAt?: number | null;
  } = {},
): Promise<void> => {
  await page.addInitScript(
    (preferences) => {
      window.localStorage.setItem(
        "zk-sats.preferences",
        JSON.stringify(preferences),
      );
    },
    { currency, lastBackupAt },
  );
};

export const importStatement = async (
  page: Page,
  fileName: string,
  csv: string,
  label: string,
  imported: number,
  {
    asNewAccount = false,
    timeout = 30_000,
  }: { asNewAccount?: boolean; timeout?: number } = {},
): Promise<void> => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();

  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Strike statements" }).click();

  if (asNewAccount) {
    await page.getByLabel("Account").click();
    await page.getByRole("option", { name: "New account" }).click();
  }

  const labelInput = page.getByTestId("source-label-input");

  if (await labelInput.isVisible()) {
    await labelInput.fill(label);
  }

  await page.getByTestId("sources-csv-input").setInputFiles([
    {
      name: fileName,
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    },
  ]);
  await page.getByTestId("strike-csv-submit").click();

  await expect(page.getByTestId("report-counts")).toContainText(
    `${imported} imported`,
    { timeout },
  );
  await expect(page.getByTestId("report-unrecognised")).toHaveCount(0);

  await page.getByTestId("strike-csv-done").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};

export const addWallet = async (
  page: Page,
  {
    label = "Ledger",
    timeout = 30_000,
  }: { label?: string; timeout?: number } = {},
): Promise<void> => {
  await page.getByTestId("sources-add").click();
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Wallet descriptor" }).click();
  await page.getByTestId("source-label-input").fill(label);
  await page
    .getByTestId("wallet-descriptor-input")
    .fill(DEMO_WALLET_DESCRIPTOR);
  await page.getByTestId("wallet-descriptor-submit").click();
  await expect(page.getByTestId("wallet-scan-done")).toBeVisible({ timeout });
  await page.getByTestId("wallet-scan-done-button").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();
};
