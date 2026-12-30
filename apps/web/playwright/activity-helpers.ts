import type { Locator, Page } from "@playwright/test";
import type { Source } from "@satbasis/core";

export const SEED_AT = Date.UTC(2024, 7, 1);

export const HOUR_MS = 3_600_000;

export const seededSource = (id: string, label: string): Source => ({
  id,
  createdAt: SEED_AT,
  updatedAt: SEED_AT,
  kind: "strike",
  label,
  status: "active",
  lastSyncedAt: null,
  lastError: null,
});

export const eventBase = {
  settlementCurrency: "EUR",
  feeSats: null,
  note: null,
  counterparty: null,
  externalId: null,
  txid: null,
  basisProvenance: "recorded" as const,
  classification: null,
};

export const sourceCellOf = (page: Page, rowText: string): Locator =>
  page
    .getByTestId("activity-row")
    .filter({ hasText: rowText })
    .locator("td")
    .last();

export const waitForFocusFrame = async (page: Page): Promise<void> => {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
};
