import { expect, type Page } from "@playwright/test";

export const findSourceId = (
  page: Page,
  label: string,
): Promise<string | null> =>
  page.evaluate(async (sourceLabel) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("zk-sats");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      const rows = await new Promise<{ id: string; label: string }[]>(
        (resolve, reject) => {
          const request = database
            .transaction("sources", "readonly")
            .objectStore("sources")
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );

      return rows.find((row) => row.label === sourceLabel)?.id ?? null;
    } finally {
      database.close();
    }
  }, label);

export const readStoredKey = (
  page: Page,
  sourceId: string,
): Promise<string | null> =>
  page.evaluate(async (id) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("zk-sats");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      const row = await new Promise<{ key?: string } | undefined>(
        (resolve, reject) => {
          const request = database
            .transaction("strike-keys", "readonly")
            .objectStore("strike-keys")
            .get(id);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );

      return row?.key ?? null;
    } finally {
      database.close();
    }
  }, sourceId);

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
