import type { Page } from "@playwright/test";

export const countAddressRowsForWallet = (
  page: Page,
  walletId: string,
): Promise<number> =>
  page.evaluate(async (id) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("zk-sats");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    try {
      const rows = await new Promise<{ walletId: string }[]>(
        (resolve, reject) => {
          const request = database
            .transaction("addresses", "readonly")
            .objectStore("addresses")
            .getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );

      return rows.filter((row) => row.walletId === id).length;
    } finally {
      database.close();
    }
  }, walletId);
