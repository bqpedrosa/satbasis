import { expect, type Page } from "@playwright/test";
import { gotoSettled } from "./settle";
import { findSourceId } from "./strike-key-helpers";

export const openWalletDescriptorIntake = async (page: Page) => {
  await gotoSettled(page, "/sources");
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();
  await page.getByTestId("add-source-intake").click();
  await page.getByRole("option", { name: "Wallet descriptor" }).click();
};

export const chooseWalletAccountType = async (
  page: Page,
  accountType: string,
) => {
  await page.getByRole("radio", { name: accountType }).check();
};

export const addWalletAccountAndScan = async (
  page: Page,
  {
    label,
    accountType,
    descriptor,
    confirmation,
  }: {
    label: string;
    accountType: string;
    descriptor: string;
    confirmation?: string;
  },
): Promise<string> => {
  await openWalletDescriptorIntake(page);
  await chooseWalletAccountType(page, accountType);
  await page.getByTestId("source-label-input").fill(label);
  await page.getByTestId("wallet-descriptor-input").fill(descriptor);
  await page.getByTestId("wallet-descriptor-submit").click();

  if (confirmation !== undefined) {
    await expect(page.getByTestId("wallet-prefix-notice")).toContainText(
      confirmation,
    );
    await page.getByTestId("wallet-prefix-confirm").click();
    await page.getByTestId("wallet-descriptor-submit").click();
  }

  await expect(page.getByTestId("wallet-results")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("wallet-scan-done")).toContainText(
    "1 UTXO found",
  );
  await page.getByTestId("wallet-scan-done-button").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();

  const sourceId = await findSourceId(page, label);

  if (sourceId === null) {
    throw new Error(`the ${label} source was not persisted`);
  }

  return sourceId;
};
