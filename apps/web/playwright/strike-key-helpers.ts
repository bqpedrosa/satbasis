import { expect, type Page } from "@playwright/test";
import { readStoreRow, readStoreRows } from "./indexed-db";

export const findSourceId = async (
  page: Page,
  label: string,
): Promise<string | null> => {
  const rows = await readStoreRows<{ id: string; label: string }>(
    page,
    "sources",
  );

  return rows.find((row) => row.label === label)?.id ?? null;
};

export const readStoredKey = async (
  page: Page,
  sourceId: string,
): Promise<string | null> => {
  const row = await readStoreRow<{ key?: string }>(
    page,
    "strike-keys",
    sourceId,
  );

  return row?.key ?? null;
};

export const addStrikeKey = async (
  page: Page,
  {
    label,
    apiKey,
    optIn,
    newAccount = false,
  }: {
    label: string;
    apiKey: string;
    optIn: boolean;
    newAccount?: boolean;
  },
): Promise<string> => {
  await page.getByTestId("sources-add").click();
  await expect(page.getByTestId("add-source-dialog")).toBeVisible();

  if (newAccount) {
    await page.getByTestId("strike-account-select").click();
    await page.getByRole("option", { name: "New account" }).click();
  }

  await page.getByTestId("source-label-input").fill(label);
  await page.getByTestId("strike-key-input").fill(apiKey);

  if (optIn) {
    await page.getByTestId("strike-key-opt-in").click();
  }

  await page.getByTestId("strike-key-submit").click();
  await expect(page.getByTestId("add-source-dialog")).toBeHidden();

  const sourceId = await findSourceId(page, label);

  if (sourceId === null) {
    throw new Error(`the source ${label} was not persisted`);
  }

  return sourceId;
};
