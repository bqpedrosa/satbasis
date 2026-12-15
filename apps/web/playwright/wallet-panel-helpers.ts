import { expect, type Page } from "@playwright/test";

export const openWalletPanel = async (page: Page) => {
  await page
    .getByTestId("source-row")
    .filter({ hasText: "Ledger" })
    .getByRole("button", { name: "Open details for Ledger" })
    .click();
  await expect(page.getByTestId("source-wallet-panel")).toBeVisible();
};

export const closeWalletPanel = async (page: Page) => {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("source-details-drawer")).toBeHidden();
};
