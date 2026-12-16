import type { Page } from "@playwright/test";
import {
  DATABASE_NAME,
  DEMO_DATABASE_NAME,
} from "../src/lib/db/database-names";

export const REAL_ONLY_SOURCE_ID = "src_real_only";
export const REAL_ONLY_EVENT_ID = "evt_real_only";

export const seedRealSentinelRows = async (page: Page): Promise<void> => {
  await page.evaluate(async (databaseName) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => {
        const created = request.result;
        created.createObjectStore("sources", { keyPath: "id" });
        created.createObjectStore("events", { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(
          ["sources", "events"],
          "readwrite",
        );
        transaction.objectStore("sources").put({
          id: "src_real_only",
          kind: "manual",
          label: "Real only source",
          status: "active",
          createdAt: 1_700_000_000_000,
          updatedAt: 1_700_000_000_000,
          lastSyncedAt: null,
          lastError: null,
        });
        transaction.objectStore("events").put({
          id: "evt_real_only",
          type: "acquisition",
          occurredAt: 1_700_000_000_000,
          updatedAt: 1_700_000_000_000,
          settlementCurrency: "EUR",
          sats: 123_456,
          feeSats: null,
          description: "Real only event",
          note: null,
          sourceId: "src_real_only",
          sourceLabel: "Real only source",
          counterparty: null,
          externalId: null,
          txid: null,
          amountMinor: 10_000,
          basisProvenance: "recorded",
          classification: null,
        });
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }, DATABASE_NAME);
};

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
