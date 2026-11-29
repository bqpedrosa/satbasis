import type { Page } from "@playwright/test";

const readFromStore = (
  page: Page,
  store: string,
  key?: string,
): Promise<unknown> =>
  page.evaluate(
    async ({ store: storeName, key: recordKey }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("zk-sats");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });

      try {
        return await new Promise<unknown>((resolve, reject) => {
          const objectStore = database
            .transaction(storeName, "readonly")
            .objectStore(storeName);
          const request =
            recordKey === undefined
              ? objectStore.getAll()
              : objectStore.get(recordKey);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      } finally {
        database.close();
      }
    },
    { store, key },
  );

export const readStoreRows = async <T>(
  page: Page,
  store: string,
): Promise<T[]> => (await readFromStore(page, store)) as T[];

export const readStoreRow = async <T>(
  page: Page,
  store: string,
  key: string,
): Promise<T | undefined> =>
  (await readFromStore(page, store, key)) as T | undefined;
