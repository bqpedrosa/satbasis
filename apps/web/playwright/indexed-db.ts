import type { Page } from "@playwright/test";
import { DEMO_DATABASE_NAME } from "../src/lib/db/database-names";

const readFromStore = (
  page: Page,
  store: string,
  key?: string,
  databaseName: string = DEMO_DATABASE_NAME,
): Promise<unknown> =>
  page.evaluate(
    async ({
      store: storeName,
      key: recordKey,
      databaseName: targetDatabase,
    }) => {
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(targetDatabase);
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
    { store, key, databaseName },
  );

export const readStoreRows = async <T>(
  page: Page,
  store: string,
  databaseName: string = DEMO_DATABASE_NAME,
): Promise<T[]> =>
  (await readFromStore(page, store, undefined, databaseName)) as T[];

export const readStoreRow = async <T>(
  page: Page,
  store: string,
  key: string,
  databaseName: string = DEMO_DATABASE_NAME,
): Promise<T | undefined> =>
  (await readFromStore(page, store, key, databaseName)) as T | undefined;
